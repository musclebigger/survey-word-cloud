use super::{State, session::HostSession};
use crate::{
    domain::{board::BoardStatus, results::QuestionResults},
    error::Result,
    service::boards::{BoardDetail, BoardPatch, NewBoard, QuestionPatch, QuestionsInput},
};
use axum::{
    Json,
    extract::{Path, State as AxumState},
    http::StatusCode,
};
use serde::Serialize;

pub async fn create(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(event): Path<String>,
    Json(input): Json<NewBoard>,
) -> Result<(StatusCode, Json<BoardDetail>)> {
    Ok((
        StatusCode::CREATED,
        Json(state.app.create_board(&event, input).await?),
    ))
}

pub async fn detail(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<Json<BoardDetail>> {
    Ok(Json(state.app.board_detail(&board).await?))
}

pub async fn update(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
    Json(patch): Json<BoardPatch>,
) -> Result<Json<BoardDetail>> {
    Ok(Json(state.app.rename_board(&board, patch).await?))
}

pub async fn replace_questions(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
    Json(input): Json<QuestionsInput>,
) -> Result<Json<BoardDetail>> {
    Ok(Json(state.app.replace_questions(&board, input).await?))
}

pub async fn update_question(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path((board, question)): Path<(String, String)>,
    Json(patch): Json<QuestionPatch>,
) -> Result<Json<BoardDetail>> {
    Ok(Json(
        state
            .app
            .set_question_effect(&board, &question, patch)
            .await?,
    ))
}

pub async fn open(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<Json<BoardDetail>> {
    Ok(Json(
        state
            .app
            .set_board_status(&board, BoardStatus::Open)
            .await?,
    ))
}

pub async fn close(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<Json<BoardDetail>> {
    Ok(Json(
        state
            .app
            .set_board_status(&board, BoardStatus::Closed)
            .await?,
    ))
}

#[derive(Serialize)]
pub struct Cleared {
    removed: u64,
}

pub async fn clear_answers(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<Json<Cleared>> {
    Ok(Json(Cleared {
        removed: state.app.clear_answers(&board).await?,
    }))
}

pub async fn delete(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<StatusCode> {
    state.app.delete_board(&board).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn results(
    AxumState(state): AxumState<State>,
    _: HostSession,
    Path(board): Path<String>,
) -> Result<Json<Vec<QuestionResults>>> {
    Ok(Json(state.app.board_results(&board).await?))
}
