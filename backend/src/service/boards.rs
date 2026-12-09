use super::App;
use crate::{
    domain::{
        board::{Board, BoardStatus, MAX_TITLE},
        effect,
        question::{Question, QuestionInput, QuestionSpec, QuestionType},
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
    pub effect_id: String,
    pub questions: Vec<QuestionInput>,
}

/// Fields that can change at any time, answers or not.
#[derive(Debug, Default, Deserialize)]
pub struct BoardPatch {
    pub title: Option<String>,
    pub effect_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct QuestionsInput {
    pub questions: Vec<QuestionInput>,
}

#[derive(Debug, Serialize)]
pub struct BoardDetail {
    #[serde(flatten)]
    pub board: Board,
    pub answer_count: i64,
    pub questions: Vec<Question>,
}

fn validate_questions(inputs: Vec<QuestionInput>) -> Result<Vec<QuestionSpec>> {
    inputs.into_iter().map(QuestionInput::validate).collect()
}

fn types_of<'a>(types: impl IntoIterator<Item = &'a QuestionType>) -> Vec<QuestionType> {
    types.into_iter().copied().collect()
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
        let effect = effect::find(&input.effect_id)?;
        let specs = validate_questions(input.questions)?;
        effect.accepts(&types_of(specs.iter().map(|spec| &spec.question_type)))?;

        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        events::get(&mut tx, event_id)
            .await?
            .ok_or(Error::NotFound("event_not_found"))?;
        let board = boards::insert(&mut tx, event_id, &title, effect.id).await?;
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

    /// Renames the board and/or rebinds it to another effect that supports its questions.
    pub async fn update_board(&self, board_id: &str, patch: BoardPatch) -> Result<BoardDetail> {
        let title = patch
            .title
            .as_deref()
            .map(|title| text::required(title, MAX_TITLE, "invalid_title"))
            .transpose()?;
        let effect = patch.effect_id.as_deref().map(effect::find).transpose()?;

        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let board = require_board(&mut tx, board_id).await?;
        if let Some(effect) = effect {
            let current = questions::list_for_board(&mut tx, board_id).await?;
            effect.accepts(&types_of(
                current.iter().map(|question| &question.question_type),
            ))?;
        }
        boards::update(
            &mut tx,
            board_id,
            title.as_deref().unwrap_or(&board.title),
            effect.map_or(board.effect_id.as_str(), |effect| effect.id),
        )
        .await?;
        let board = require_board(&mut tx, board_id).await?;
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
        effect::find(&board.effect_id)?
            .accepts(&types_of(specs.iter().map(|spec| &spec.question_type)))?;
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
