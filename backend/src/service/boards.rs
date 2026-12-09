use super::App;
use crate::{
    domain::{
        board::{Board, BoardStatus, MAX_TITLE, check_question_count},
        question::{Question, QuestionInput, QuestionSpec},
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

/// The complete set of questions (content and effects) to publish as the next version.
#[derive(Debug, Deserialize)]
pub struct Publication {
    pub questions: Vec<QuestionInput>,
}

/// A board with its current version of questions and the answers to that version.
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
    let answer_count = answers::count_current(conn, &board.id).await?;
    let questions = questions::list_version(conn, &board.id, board.version).await?;
    Ok(BoardDetail {
        board,
        answer_count,
        questions,
    })
}

impl App {
    /// Creates a draft board whose questions are version 1.
    pub async fn create_board(&self, event_id: &str, input: NewBoard) -> Result<BoardDetail> {
        let title = text::required(&input.title, MAX_TITLE, "invalid_title")?;
        let specs = validate_questions(input.questions)?;

        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        events::get(&mut tx, event_id)
            .await?
            .ok_or(Error::NotFound("event_not_found"))?;
        let board = boards::insert(&mut tx, event_id, &title).await?;
        questions::insert_all(&mut tx, &board.id, board.version, &specs).await?;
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

    /// Publishes the questions as the board's next version. Nothing is modified or deleted:
    /// earlier versions and their answers stay stored, and the screen, the participant page and
    /// the results switch to the new version, which starts with no answers.
    pub async fn publish(&self, board_id: &str, publication: Publication) -> Result<BoardDetail> {
        let specs = validate_questions(publication.questions)?;

        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        require_board(&mut tx, board_id).await?;
        let version = boards::next_version(&mut tx, board_id).await?;
        questions::insert_all(&mut tx, board_id, version, &specs).await?;
        let board = require_board(&mut tx, board_id).await?;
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

    /// Deletes the answers to the current version and returns how many were removed.
    pub async fn clear_answers(&self, board_id: &str) -> Result<u64> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        let removed = answers::clear_current(&mut tx, board_id).await?;
        tx.commit().await?;
        self.board_changed(&board);
        Ok(removed)
    }

    /// Deletes the board with every version of its questions and answers.
    pub async fn delete_board(&self, board_id: &str) -> Result<()> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        boards::delete(&mut tx, board_id).await?;
        tx.commit().await?;
        self.board_changed(&board);
        Ok(())
    }

    /// Results of every question in the current version, read from one snapshot.
    pub async fn board_results(&self, board_id: &str) -> Result<Vec<QuestionResults>> {
        let mut tx = self.pool.begin().await?;
        let board = require_board(&mut tx, board_id).await?;
        let mut all = Vec::new();
        for question in questions::list_version(&mut tx, board_id, board.version).await? {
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
