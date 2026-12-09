use super::App;
use crate::{
    domain::{
        board::{Board, BoardStatus, MAX_TITLE, check_question_count},
        question::{Question, QuestionInput, QuestionSpec, validate_effect_id},
        results::QuestionResults,
        text,
    },
    error::{Error, Result},
    store::{Conn, answers, boards, events, questions, results},
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct NewBoard {
    pub title: String,
    pub questions: Vec<QuestionInput>,
}

#[derive(Debug, Deserialize)]
pub struct BoardPatch {
    pub title: String,
}

#[derive(Debug, Deserialize)]
pub struct QuestionsInput {
    pub questions: Vec<QuestionInput>,
}

/// Presentation of one question; can change at any time, answers or not.
#[derive(Debug, Deserialize)]
pub struct QuestionPatch {
    pub effect_id: String,
}

#[derive(Debug, Serialize)]
pub struct BoardDetail {
    #[serde(flatten)]
    pub board: Board,
    pub answer_count: i64,
    pub questions: Vec<Question>,
}

fn validate_questions(inputs: Vec<QuestionInput>) -> Result<Vec<QuestionSpec>> {
    check_question_count(inputs.len())?;
    inputs.into_iter().map(QuestionInput::validate).collect()
}

async fn require_board(conn: &mut Conn, board_id: &str) -> Result<Board> {
    boards::get(conn, board_id)
        .await?
        .ok_or(Error::NotFound("board_not_found"))
}

async fn load_detail(conn: &mut Conn, board: Board) -> Result<BoardDetail> {
    let answer_count = answers::count_for_board(conn, &board.id).await?;
    let questions = questions::list_for_board(conn, &board.id).await?;
    Ok(BoardDetail {
        board,
        answer_count,
        questions,
    })
}

impl App {
    pub async fn create_board(&self, event_id: &str, input: NewBoard) -> Result<BoardDetail> {
        let title = text::required(&input.title, MAX_TITLE, "invalid_title")?;
        let specs = validate_questions(input.questions)?;

        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        events::get(&mut tx, event_id)
            .await?
            .ok_or(Error::NotFound("event_not_found"))?;
        let board = boards::insert(&mut tx, event_id, &title).await?;
        questions::insert_all(&mut tx, &board.id, &specs).await?;
        let detail = load_detail(&mut tx, board).await?;
        tx.commit().await?;
        self.board_changed(&detail.board);
        Ok(detail)
    }

    pub async fn board_detail(&self, board_id: &str) -> Result<BoardDetail> {
        let mut tx = self.pool.begin().await?;
        let board = require_board(&mut tx, board_id).await?;
        let detail = load_detail(&mut tx, board).await?;
        tx.commit().await?;
        Ok(detail)
    }

    pub async fn rename_board(&self, board_id: &str, patch: BoardPatch) -> Result<BoardDetail> {
        let title = text::required(&patch.title, MAX_TITLE, "invalid_title")?;
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        require_board(&mut tx, board_id).await?;
        boards::rename(&mut tx, board_id, &title).await?;
        let board = require_board(&mut tx, board_id).await?;
        let detail = load_detail(&mut tx, board).await?;
        tx.commit().await?;
        self.board_changed(&detail.board);
        Ok(detail)
    }

    /// Rebinds one question to another effect. Allowed with answers: it only changes how
    /// results are presented, never what was asked.
    pub async fn set_question_effect(
        &self,
        board_id: &str,
        question_id: &str,
        patch: QuestionPatch,
    ) -> Result<BoardDetail> {
        let effect_id = validate_effect_id(&patch.effect_id)?;
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        if !questions::set_effect(&mut tx, board_id, question_id, &effect_id).await? {
            return Err(Error::NotFound("question_not_found"));
        }
        let detail = load_detail(&mut tx, board).await?;
        tx.commit().await?;
        self.board_changed(&detail.board);
        Ok(detail)
    }

    /// Replaces all questions. Refused once the board has answers: clear them first, so
    /// results can never describe questions other than the ones answered.
    pub async fn replace_questions(
        &self,
        board_id: &str,
        input: QuestionsInput,
    ) -> Result<BoardDetail> {
        let specs = validate_questions(input.questions)?;

        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        if answers::count_for_board(&mut tx, board_id).await? > 0 {
            return Err(Error::Conflict("board_has_answers"));
        }
        questions::delete_for_board(&mut tx, board_id).await?;
        questions::insert_all(&mut tx, board_id, &specs).await?;
        let detail = load_detail(&mut tx, board).await?;
        tx.commit().await?;
        self.board_changed(&detail.board);
        Ok(detail)
    }

    pub async fn set_board_status(
        &self,
        board_id: &str,
        status: BoardStatus,
    ) -> Result<BoardDetail> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        require_board(&mut tx, board_id).await?;
        boards::set_status(&mut tx, board_id, status).await?;
        let board = require_board(&mut tx, board_id).await?;
        let detail = load_detail(&mut tx, board).await?;
        tx.commit().await?;
        self.board_changed(&detail.board);
        Ok(detail)
    }

    /// Deletes every answer on the board and returns how many were removed.
    pub async fn clear_answers(&self, board_id: &str) -> Result<u64> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        let removed = answers::clear_for_board(&mut tx, board_id).await?;
        tx.commit().await?;
        self.board_changed(&board);
        Ok(removed)
    }

    pub async fn delete_board(&self, board_id: &str) -> Result<()> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        boards::delete(&mut tx, board_id).await?;
        tx.commit().await?;
        self.board_changed(&board);
        Ok(())
    }

    /// Results of every question on the board, read from one snapshot.
    pub async fn board_results(&self, board_id: &str) -> Result<Vec<QuestionResults>> {
        let mut tx = self.pool.begin().await?;
        require_board(&mut tx, board_id).await?;
        let mut all = Vec::new();
        for question in questions::list_for_board(&mut tx, board_id).await? {
            all.push(results::for_question(&mut tx, &question).await?);
        }
        tx.commit().await?;
        Ok(all)
    }

    pub async fn ensure_board(&self, board_id: &str) -> Result<()> {
        let mut conn = self.pool.acquire().await?;
        require_board(&mut conn, board_id).await.map(|_| ())
    }
}
