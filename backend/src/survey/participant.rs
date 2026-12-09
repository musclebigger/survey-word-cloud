use super::{Question, collection};
use crate::{
    State, auth,
    error::{Error, Result},
};
use axum::{
    Json,
    extract::{Path, State as AxumState},
    http::StatusCode,
};
use axum_extra::extract::cookie::CookieJar;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Serialize)]
pub struct Current {
    question: Option<Question>,
}

pub async fn ensure_event(state: &State, event: &str) -> Result<()> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM events WHERE id = ?)")
        .bind(event)
        .fetch_one(&state.pool)
        .await?;
    if !exists {
        return Err(Error(StatusCode::NOT_FOUND, "event_not_found"));
    }
    Ok(())
}

pub async fn current(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
) -> Result<Json<Current>> {
    ensure_event(&state, &event).await?;
    let question = sqlx::query_as(
        "SELECT id, prompt, is_open FROM questions WHERE event_id = ? AND is_open = 1 ORDER BY rowid DESC LIMIT 1",
    )
    .bind(&event)
    .fetch_optional(&state.pool)
    .await?;
    Ok(Json(Current { question }))
}

pub(super) fn guest(jar: &CookieJar) -> Option<&str> {
    let value = jar.get("guest")?.value();
    Uuid::parse_str(value).ok()?;
    Some(value)
}

pub async fn join(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
) -> Result<(CookieJar, Json<Current>)> {
    let current = current(AxumState(state.clone()), Path(event.clone())).await?;
    if guest(&jar).is_some() {
        return Ok((jar, current));
    }
    let cookie = auth::cookie(
        "guest".into(),
        Uuid::new_v4().to_string(),
        format!("/api/events/{event}"),
        state.secure_cookies,
        86400,
    );
    Ok((jar.add(cookie), current))
}

#[derive(Deserialize)]
pub struct Submit {
    question_id: String,
    keywords: Vec<String>,
}

pub async fn submit(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
    Json(input): Json<Submit>,
) -> Result<StatusCode> {
    let guest = guest(&jar).ok_or(Error(StatusCode::UNAUTHORIZED, "join_required"))?;
    let status = collection::submit(
        &state.pool,
        &event,
        &input.question_id,
        guest,
        &input.keywords,
    )
    .await?;
    if status == StatusCode::CREATED {
        state.updates.changed(&event);
    }
    Ok(status)
}
