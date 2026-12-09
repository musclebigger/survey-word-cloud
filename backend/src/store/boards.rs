use super::{Conn, new_id};
use crate::{
    domain::board::{Board, BoardStatus, BoardSummary},
    error::{Error, Result},
};

type Row = (String, String, String, String, i64, i64);

fn board(row: Row) -> Result<Board> {
    let (id, event_id, title, status, version, created_at) = row;
    Ok(Board {
        id,
        event_id,
        title,
        status: BoardStatus::parse(&status).ok_or(Error::Internal("invalid_board_status"))?,
        version,
        created_at,
    })
}

pub async fn insert(conn: &mut Conn, event_id: &str, title: &str) -> Result<Board> {
    let row: Row = sqlx::query_as(
        "INSERT INTO boards (id, event_id, title, status, version, created_at)
         VALUES (?, ?, ?, ?, 1, unixepoch())
         RETURNING id, event_id, title, status, version, created_at",
    )
    .bind(new_id())
    .bind(event_id)
    .bind(title)
    .bind(BoardStatus::Draft.as_str())
    .fetch_one(conn)
    .await?;
    board(row)
}

pub async fn get(conn: &mut Conn, id: &str) -> Result<Option<Board>> {
    let row: Option<Row> = sqlx::query_as(
        "SELECT id, event_id, title, status, version, created_at FROM boards WHERE id = ?",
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
    status: String,
    version: i64,
    created_at: i64,
    question_count: i64,
    answer_count: i64,
}

pub async fn list_for_event(conn: &mut Conn, event_id: &str) -> Result<Vec<BoardSummary>> {
    let rows: Vec<SummaryRow> = sqlx::query_as(
        "SELECT b.id, b.event_id, b.title, b.status, b.version, b.created_at,
                (SELECT COUNT(*) FROM board_questions q
                 WHERE q.board_id = b.id AND q.version = b.version) AS question_count,
                (SELECT COUNT(*) FROM answers a JOIN board_questions q ON q.id = a.question_id
                 WHERE q.board_id = b.id AND q.version = b.version) AS answer_count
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
                    row.status,
                    row.version,
                    row.created_at,
                ))?,
                question_count: row.question_count,
                answer_count: row.answer_count,
            })
        })
        .collect()
}

pub async fn rename(conn: &mut Conn, id: &str, title: &str) -> Result<()> {
    sqlx::query("UPDATE boards SET title = ? WHERE id = ?")
        .bind(title)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Makes the next version current and returns its number.
pub async fn next_version(conn: &mut Conn, id: &str) -> Result<i64> {
    Ok(
        sqlx::query_scalar(
            "UPDATE boards SET version = version + 1 WHERE id = ? RETURNING version",
        )
        .bind(id)
        .fetch_one(conn)
        .await?,
    )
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
