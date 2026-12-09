use super::{State, session::Guest};
use crate::{
    domain::answer::AnswerInput,
    error::Result,
    service::participation::{GuestBoard, Submission},
};
use axum::{
    Json,
    extract::{Path, State as AxumState},
    http::StatusCode,
};
use axum_extra::extract::cookie::CookieJar;

pub async fn board(
    AxumState(state): AxumState<State>,
    guest: Guest,
    Path(board): Path<String>,
) -> Result<Json<GuestBoard>> {
    Ok(Json(
        state.app.guest_board(&board, guest.0.as_deref()).await?,
    ))
}

/// Gives the participant an anonymous id (cookie) and returns the board.
pub async fn join(
    AxumState(state): AxumState<State>,
    guest: Guest,
    jar: CookieJar,
    Path(board): Path<String>,
) -> Result<(CookieJar, Json<GuestBoard>)> {
    let view = state.app.guest_board(&board, guest.0.as_deref()).await?;
    let (_, jar) = guest.ensure(state.secure_cookies, jar);
    Ok((jar, Json(view)))
}

pub async fn submit(
    AxumState(state): AxumState<State>,
    guest: Guest,
    Path(board): Path<String>,
    Json(input): Json<AnswerInput>,
) -> Result<StatusCode> {
    let guest = guest.required()?;
    Ok(
        match state.app.submit_answer(&board, &guest, input).await? {
            Submission::Created => StatusCode::CREATED,
            Submission::Unchanged => StatusCode::OK,
        },
    )
}
