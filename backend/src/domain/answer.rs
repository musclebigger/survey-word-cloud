use super::{
    question::{Question, QuestionType},
    text,
};
use crate::error::{Error, Result};
use serde::Deserialize;
use std::collections::BTreeSet;

pub const MAX_TEXT: usize = 40;

/// A participant's answer as submitted, before validation against the question.
#[derive(Debug, Clone, Deserialize)]
pub struct AnswerInput {
    pub question_id: String,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub option_ids: Option<Vec<String>>,
}

/// A validated answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Answer {
    Text { key: String, text: String },
    Options(BTreeSet<String>),
}

impl Answer {
    pub fn parse(question: &Question, input: &AnswerInput) -> Result<Self> {
        if question.question_type == QuestionType::OpenText {
            if input.option_ids.is_some() {
                return Err(Error::Invalid("options_not_allowed"));
            }
            let raw = input
                .text
                .as_deref()
                .ok_or(Error::Invalid("text_required"))?;
            let text = text::required(raw, MAX_TEXT, "invalid_text")?;
            return Ok(Self::Text {
                key: text::grouping_key(&text),
                text,
            });
        }

        if input.text.is_some() {
            return Err(Error::Invalid("text_not_allowed"));
        }
        let ids = input
            .option_ids
            .as_deref()
            .filter(|ids| !ids.is_empty())
            .ok_or(Error::Invalid("option_required"))?;
        let picked: BTreeSet<String> = ids.iter().cloned().collect();
        if picked.len() != ids.len() {
            return Err(Error::Invalid("duplicate_option"));
        }
        if question.question_type.is_single_pick() && picked.len() != 1 {
            return Err(Error::Invalid("single_option_required"));
        }
        if !picked
            .iter()
            .all(|id| question.options.iter().any(|option| &option.id == id))
        {
            return Err(Error::Invalid("unknown_option"));
        }
        Ok(Self::Options(picked))
    }

    /// Identity of the answer, used to recognise an idempotent retry.
    pub fn keys(&self) -> BTreeSet<String> {
        match self {
            Self::Text { key, .. } => BTreeSet::from([key.clone()]),
            Self::Options(ids) => ids.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::question::QuestionOption;

    fn question(question_type: QuestionType) -> Question {
        Question {
            id: "q".into(),
            position: 0,
            prompt: "?".into(),
            question_type,
            options: ["a", "b", "c"]
                .map(|id| QuestionOption {
                    id: id.into(),
                    label: id.to_uppercase(),
                })
                .to_vec(),
            effect_id: "blocks".into(),
        }
    }

    fn text(value: &str) -> AnswerInput {
        AnswerInput {
            question_id: "q".into(),
            text: Some(value.into()),
            option_ids: None,
        }
    }

    fn pick(ids: &[&str]) -> AnswerInput {
        AnswerInput {
            question_id: "q".into(),
            text: None,
            option_ids: Some(ids.iter().map(|id| id.to_string()).collect()),
        }
    }

    #[test]
    fn open_text() {
        let answer = Answer::parse(
            &question(QuestionType::OpenText),
            &text(" Data  Ownership "),
        )
        .unwrap();
        assert_eq!(
            answer,
            Answer::Text {
                key: "data ownership".into(),
                text: "Data  Ownership".into()
            }
        );
        assert_eq!(
            Answer::parse(&question(QuestionType::OpenText), &pick(&["a"])),
            Err(Error::Invalid("options_not_allowed"))
        );
        assert_eq!(
            Answer::parse(&question(QuestionType::OpenText), &text(&"x".repeat(41))),
            Err(Error::Invalid("invalid_text"))
        );
    }

    #[test]
    fn single_pick() {
        let single = question(QuestionType::SingleChoice);
        assert_eq!(
            Answer::parse(&single, &pick(&["b"])).unwrap(),
            Answer::Options(BTreeSet::from(["b".to_string()]))
        );
        assert_eq!(
            Answer::parse(&single, &pick(&["a", "b"])),
            Err(Error::Invalid("single_option_required"))
        );
        assert_eq!(
            Answer::parse(&question(QuestionType::TrueFalse), &pick(&["a", "b"])),
            Err(Error::Invalid("single_option_required"))
        );
    }

    #[test]
    fn multiple_pick() {
        let multiple = question(QuestionType::MultipleChoice);
        assert!(Answer::parse(&multiple, &pick(&["a", "c"])).is_ok());
        assert_eq!(
            Answer::parse(&multiple, &pick(&[])),
            Err(Error::Invalid("option_required"))
        );
        assert_eq!(
            Answer::parse(&multiple, &pick(&["a", "a"])),
            Err(Error::Invalid("duplicate_option"))
        );
        assert_eq!(
            Answer::parse(&multiple, &pick(&["z"])),
            Err(Error::Invalid("unknown_option"))
        );
        assert_eq!(
            Answer::parse(&multiple, &text("a")),
            Err(Error::Invalid("text_not_allowed"))
        );
    }
}
