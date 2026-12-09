use super::{Conn, new_id};
use crate::{
    domain::board::{Board, BoardStatus, BoardSummary},
    error::{Error, Result},
};

type Row = (String, String, String, String, String, i64);

fn board(row: Row) -> Result<Board> {
    let (id, event_id, title, effect_id, status, created_at) = row;
    Ok(Board {
        id,
        event_id,
        title,
        effect_id,
        status: BoardStatus::parse(&status).ok_or(Error::Internal("invalid_board_status"))?,
        created_at,
    })
}

pub async fn insert(
    conn: &mut Conn,
    event_id: &str,
    title: &str,
    effect_id: &str,
) -> Result<Board> {
    let row: Row = sqlx::query_as(
        "INSERT INTO boards (id, event_id, title, effect_id, status, created_at)
         VALUES (?, ?, ?, ?, ?, unixepoch())
         RETURNING id, event_id, title, effect_id, status, created_at",
    )
    .bind(new_id())
    .bind(event_id)
    .bind(title)
    .bind(effect_id)
    .bind(BoardStatus::Draft.as_str())
    .fetch_one(conn)
    .await?;
    board(row)
}

pub async fn get(conn: &mut Conn, id: &str) -> Result<Option<Board>> {
    let row: Option<Row> = sqlx::query_as(
        "SELECT id, event_id, title, effect_id, status, created_at FROM boards WHERE id = ?",
    )
    .bind(id)
    .fetch_optional(conn)
    .await?;
    row.map(board).transpose()
}

#[derive(sqlx::FromRow)]
struct SummaryRow {
    id: String,
    event_id: String,
    title: String,
    effect_id: String,
    status: String,
    created_at: i64,
    question_count: i64,
    answer_count: i64,
}

pub async fn list_for_event(conn: &mut Conn, event_id: &str) -> Result<Vec<BoardSummary>> {
    let rows: Vec<SummaryRow> = sqlx::query_as(
        "SELECT b.id, b.event_id, b.title, b.effect_id, b.status, b.created_at,
                (SELECT COUNT(*) FROM board_questions q WHERE q.board_id = b.id) AS question_count,
                (SELECT COUNT(*) FROM answers a JOIN board_questions q ON q.id = a.question_id
                 WHERE q.board_id = b.id) AS answer_count
         FROM boards b WHERE b.event_id = ? ORDER BY b.created_at, b.rowid",
    )
    .bind(event_id)
    .fetch_all(conn)
    .await?;
    rows.into_iter()
        .map(|row| {
            Ok(BoardSummary {
                board: board((
                    row.id,
                    row.event_id,
                    row.title,
                    row.effect_id,
                    row.status,
                    row.created_at,
                ))?,
                question_count: row.question_count,
                answer_count: row.answer_count,
            })
        })
        .collect()
}

pub async fn update(conn: &mut Conn, id: &str, title: &str, effect_id: &str) -> Result<()> {
    sqlx::query("UPDATE boards SET title = ?, effect_id = ? WHERE id = ?")
        .bind(title)
        .bind(effect_id)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn set_status(conn: &mut Conn, id: &str, status: BoardStatus) -> Result<()> {
    sqlx::query("UPDATE boards SET status = ? WHERE id = ?")
        .bind(status.as_str())
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete(conn: &mut Conn, id: &str) -> Result<()> {
    sqlx::query("DELETE FROM boards WHERE id = ?")
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}
