use super::{Question, collection};
use crate::{
    State, auth,
    error::{Result, required},
};
use axum::{
    Json,
    extract::{Path, State as AxumState},
    http::StatusCode,
};
use axum_extra::extract::cookie::CookieJar;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Deserialize)]
pub struct Create {
    name: String,
}

#[derive(Serialize)]
pub struct Event {
    id: String,
    join_url: String,
}

pub async fn create(
    AxumState(state): AxumState<State>,
    jar: CookieJar,
    Json(input): Json<Create>,
) -> Result<(StatusCode, Json<Event>)> {
    auth::require(&state, &jar).await?;
    let id = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO events VALUES (?, ?)")
        .bind(&id)
        .bind(required(&input.name, 120)?)
        .execute(&state.pool)
        .await?;
    let join_url = format!("{}/join/{id}", state.public_url);
    Ok((StatusCode::CREATED, Json(Event { id, join_url })))
}

#[derive(Deserialize)]
pub struct Publish {
    prompt: String,
}

pub async fn publish(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
    Json(input): Json<Publish>,
) -> Result<(StatusCode, Json<Question>)> {
    auth::require(&state, &jar).await?;
    let question = collection::publish(&state.pool, &event, &input.prompt).await?;
    state.updates.changed(&event);
    Ok((StatusCode::CREATED, Json(question)))
}

pub async fn close(
    AxumState(state): AxumState<State>,
    Path((event, question)): Path<(String, String)>,
    jar: CookieJar,
) -> Result<StatusCode> {
    auth::require(&state, &jar).await?;
    collection::close(&state.pool, &event, &question).await?;
    state.updates.changed(&event);
    Ok(StatusCode::NO_CONTENT)
}
