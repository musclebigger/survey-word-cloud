use super::{
    Question, participant,
    results::{Results, snapshot},
};
use crate::{
    State, auth,
    error::{Error, Result, required},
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
pub struct Publish {
    prompts: Vec<String>,
}

pub async fn publish(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
    Json(input): Json<Publish>,
) -> Result<(StatusCode, Json<Vec<Question>>)> {
    auth::require(&state, &jar).await?;
    participant::ensure_event(&state, &event).await?;
    if input.prompts.len() != 2 {
        return Err(Error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "two_questions_required",
        ));
    }
    let prompts: Vec<&str> = input
        .prompts
        .iter()
        .map(|prompt| required(prompt, 300))
        .collect::<Result<_>>()?;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    sqlx::query("UPDATE questions SET is_open = 0 WHERE event_id = ?")
        .bind(&event)
        .execute(&mut *tx)
        .await?;
    let mut questions = Vec::new();
    let group = Uuid::new_v4().to_string();
    for prompt in prompts {
        let question = Question {
            id: Uuid::new_v4().to_string(),
            prompt: prompt.to_owned(),
            is_open: true,
        };
        sqlx::query("INSERT INTO questions (id, event_id, prompt, is_open, question_set) VALUES (?, ?, ?, 1, ?)").bind(&question.id).bind(&event).bind(prompt).bind(&group).execute(&mut *tx).await?;
        questions.push(question);
    }
    tx.commit().await?;
    state.updates.changed(&event);
    Ok((StatusCode::CREATED, Json(questions)))
}

pub async fn close(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
) -> Result<StatusCode> {
    auth::require(&state, &jar).await?;
    participant::ensure_event(&state, &event).await?;
    sqlx::query("UPDATE questions SET is_open = 0 WHERE event_id = ? AND is_open = 1")
        .bind(&event)
        .execute(&state.pool)
        .await?;
    state.updates.changed(&event);
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize)]
pub struct Cleared {
    removed: u64,
}

/// Deletes every submission of the event (all rounds). Questions and their open state are kept,
/// so guests whose answers were removed can answer again.
pub async fn clear(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
) -> Result<Json<Cleared>> {
    auth::require(&state, &jar).await?;
    participant::ensure_event(&state, &event).await?;
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await?;
    sqlx::query(
        "DELETE FROM submission_keywords WHERE submission_id IN
         (SELECT s.id FROM submissions s JOIN questions q ON q.id = s.question_id WHERE q.event_id = ?)",
    )
    .bind(&event)
    .execute(&mut *tx)
    .await?;
    let removed = sqlx::query(
        "DELETE FROM submissions WHERE question_id IN (SELECT id FROM questions WHERE event_id = ?)",
    )
    .bind(&event)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    state.updates.changed(&event);
    Ok(Json(Cleared { removed }))
}

pub async fn results(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
) -> Result<Json<Vec<Results>>> {
    auth::require(&state, &jar).await?;
    participant::ensure_event(&state, &event).await?;
    let mut tx = state.pool.begin().await?;
    let questions = latest(&mut tx, &event).await?;
    let mut results = Vec::new();
    for question in questions {
        results.push(snapshot(&mut tx, question).await?);
    }
    tx.commit().await?;
    Ok(Json(results))
}

#[derive(Serialize)]
pub struct GuestQuestion {
    #[serde(flatten)]
    question: Question,
    submitted: bool,
}

pub async fn guest_questions(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
) -> Result<Json<Vec<GuestQuestion>>> {
    participant::ensure_event(&state, &event).await?;
    let mut tx = state.pool.begin().await?;
    let questions = latest(&mut tx, &event).await?;
    let mut result = Vec::new();
    for question in questions {
        let submitted = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM submissions WHERE question_id = ? AND guest_id = ?)",
        )
        .bind(&question.id)
        .bind(participant::guest(&jar))
        .fetch_one(&mut *tx)
        .await?;
        result.push(GuestQuestion {
            question,
            submitted,
        });
    }
    tx.commit().await?;
    Ok(Json(result))
}

async fn latest(tx: &mut sqlx::SqliteConnection, event: &str) -> Result<Vec<Question>> {
    Ok(sqlx::query_as("WITH newest AS (SELECT id, question_set FROM questions WHERE event_id = ? ORDER BY rowid DESC LIMIT 1) SELECT q.id, q.prompt, q.is_open FROM questions q JOIN newest n ON q.id = n.id OR q.question_set = n.question_set ORDER BY q.rowid")
        .bind(event).fetch_all(tx).await?)
}
