use super::App;
use crate::{
    domain::{
        answer::{Answer, AnswerInput},
        board::BoardStatus,
        question::Question,
    },
    error::{Error, Result},
    store::{answers, boards, questions},
};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct GuestQuestion {
    #[serde(flatten)]
    pub question: Question,
    pub submitted: bool,
}

/// What a participant sees after scanning a board's QR code.
#[derive(Debug, Serialize)]
pub struct GuestBoard {
    pub id: String,
    pub title: String,
    pub status: BoardStatus,
    pub questions: Vec<GuestQuestion>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Submission {
    Created,
    /// The guest resent the same answer.
    Unchanged,
}

impl App {
    pub async fn guest_board(&self, board_id: &str, guest_id: Option<&str>) -> Result<GuestBoard> {
        let mut tx = self.pool.begin().await?;
        let board = boards::get(&mut tx, board_id)
            .await?
            .ok_or(Error::NotFound("board_not_found"))?;
        let answered = match guest_id {
            Some(guest_id) => answers::answered_questions(&mut tx, board_id, guest_id).await?,
            None => Default::default(),
        };
        let questions = questions::list_version(&mut tx, board_id, board.version).await?;
        tx.commit().await?;
        Ok(GuestBoard {
            id: board.id,
            title: board.title,
            status: board.status,
            questions: questions
                .into_iter()
                .map(|question| GuestQuestion {
                    submitted: answered.contains(&question.id),
                    question,
                })
                .collect(),
        })
    }

    /// One answer per guest and question of the current version. Resending the same answer is accepted (even after
    /// the board closed); a different second answer is a conflict.
    pub async fn submit_answer(
        &self,
        board_id: &str,
        guest_id: &str,
        input: AnswerInput,
    ) -> Result<Submission> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = boards::get(&mut tx, board_id)
            .await?
            .ok_or(Error::NotFound("board_not_found"))?;
        let current = questions::list_version(&mut tx, board_id, board.version)
            .await?
            .into_iter()
            .find(|question| question.id == input.question_id);
        let Some(question) = current else {
            // A participant still showing an earlier version: tell them to reload.
            return Err(
                if questions::exists_in_board(&mut tx, board_id, &input.question_id).await? {
                    Error::Conflict("question_outdated")
                } else {
                    Error::NotFound("question_not_found")
                },
            );
        };
        let answer = Answer::parse(&question, &input)?;

        if let Some(existing) = answers::find(&mut tx, &question.id, guest_id).await? {
            let stored = answers::keys(&mut tx, existing).await?;
            tx.commit().await?;
            return if stored == answer.keys() {
                Ok(Submission::Unchanged)
            } else {
                Err(Error::Conflict("already_submitted"))
            };
        }
        if board.status != BoardStatus::Open {
            return Err(Error::Conflict("board_not_open"));
        }
        answers::insert(&mut tx, &question.id, guest_id, &answer).await?;
        tx.commit().await?;
        self.board_changed(&board);
        Ok(Submission::Created)
    }
}
