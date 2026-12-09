use super::{Conn, new_id};
use crate::{
    domain::question::{Question, QuestionOption, QuestionSpec, QuestionType},
    error::{Error, Result},
};

pub async fn insert_all(conn: &mut Conn, board_id: &str, specs: &[QuestionSpec]) -> Result<()> {
    for (position, spec) in specs.iter().enumerate() {
        let question_id = new_id();
        sqlx::query(
            "INSERT INTO board_questions (id, board_id, position, prompt, question_type, effect_id)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(&question_id)
        .bind(board_id)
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

/// Removes the board's questions; options and answers go with them (ON DELETE CASCADE).
pub async fn delete_for_board(conn: &mut Conn, board_id: &str) -> Result<()> {
    sqlx::query("DELETE FROM board_questions WHERE board_id = ?")
        .bind(board_id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn list_for_board(conn: &mut Conn, board_id: &str) -> Result<Vec<Question>> {
    let rows: Vec<(String, i64, String, String, String)> = sqlx::query_as(
        "SELECT id, position, prompt, question_type, effect_id FROM board_questions
         WHERE board_id = ? ORDER BY position",
    )
    .bind(board_id)
    .fetch_all(&mut *conn)
    .await?;
    let options: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT o.question_id, o.id, o.label FROM question_options o
         JOIN board_questions q ON q.id = o.question_id
         WHERE q.board_id = ? ORDER BY o.question_id, o.position",
    )
    .bind(board_id)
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

/// Rebinds one question to another effect. Returns false if the question is not on the board.
pub async fn set_effect(
    conn: &mut Conn,
    board_id: &str,
    question_id: &str,
    effect_id: &str,
) -> Result<bool> {
    let updated =
        sqlx::query("UPDATE board_questions SET effect_id = ? WHERE id = ? AND board_id = ?")
            .bind(effect_id)
            .bind(question_id)
            .bind(board_id)
            .execute(conn)
            .await?;
    Ok(updated.rows_affected() > 0)
}
