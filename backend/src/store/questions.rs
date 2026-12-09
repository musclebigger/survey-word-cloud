use super::{Conn, new_id};
use crate::{
    domain::question::{Question, QuestionOption, QuestionSpec, QuestionType},
    error::{Error, Result},
};

/// Stores `specs` as version `version` of the board's questions.
pub async fn insert_all(
    conn: &mut Conn,
    board_id: &str,
    version: i64,
    specs: &[QuestionSpec],
) -> Result<()> {
    for (position, spec) in specs.iter().enumerate() {
        let question_id = new_id();
        sqlx::query(
            "INSERT INTO board_questions (id, board_id, version, position, prompt, question_type, effect_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&question_id)
        .bind(board_id)
        .bind(version)
        .bind(position as i64)
        .bind(&spec.prompt)
        .bind(spec.question_type.as_str())
        .bind(&spec.effect_id)
        .execute(&mut *conn)
        .await?;
        for (option_position, label) in spec.options.iter().enumerate() {
            sqlx::query(
                "INSERT INTO question_options (id, question_id, position, label) VALUES (?, ?, ?, ?)",
            )
            .bind(new_id())
            .bind(&question_id)
            .bind(option_position as i64)
            .bind(label)
            .execute(&mut *conn)
            .await?;
        }
    }
    Ok(())
}

/// The questions of one version of a board, in order.
pub async fn list_version(conn: &mut Conn, board_id: &str, version: i64) -> Result<Vec<Question>> {
    let rows: Vec<(String, i64, String, String, String)> = sqlx::query_as(
        "SELECT id, position, prompt, question_type, effect_id FROM board_questions
         WHERE board_id = ? AND version = ? ORDER BY position",
    )
    .bind(board_id)
    .bind(version)
    .fetch_all(&mut *conn)
    .await?;
    let options: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT o.question_id, o.id, o.label FROM question_options o
         JOIN board_questions q ON q.id = o.question_id
         WHERE q.board_id = ? AND q.version = ? ORDER BY o.question_id, o.position",
    )
    .bind(board_id)
    .bind(version)
    .fetch_all(&mut *conn)
    .await?;
    rows.into_iter()
        .map(|(id, position, prompt, question_type, effect_id)| {
            let options = options
                .iter()
                .filter(|(question_id, _, _)| *question_id == id)
                .map(|(_, option_id, label)| QuestionOption {
                    id: option_id.clone(),
                    label: label.clone(),
                })
                .collect();
            Ok(Question {
                id,
                position,
                prompt,
                question_type: QuestionType::parse(&question_type)
                    .ok_or(Error::Internal("invalid_question_type"))?,
                options,
                effect_id,
            })
        })
        .collect()
}

/// Whether the question belongs to any version of the board.
pub async fn exists_in_board(conn: &mut Conn, board_id: &str, question_id: &str) -> Result<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM board_questions WHERE id = ? AND board_id = ?)",
    )
    .bind(question_id)
    .bind(board_id)
    .fetch_one(conn)
    .await?)
}
