use super::text;
use crate::error::{Error, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

pub const MAX_PROMPT: usize = 300;
pub const MAX_OPTION: usize = 200;
pub const MIN_OPTIONS: usize = 2;
pub const MAX_OPTIONS: usize = 10;
pub const MAX_EFFECT_ID: usize = 64;
/// Options generated for `TrueFalse` questions.
pub const TRUE_FALSE_OPTIONS: [&str; 2] = ["True", "False"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuestionType {
    OpenText,
    SingleChoice,
    MultipleChoice,
    TrueFalse,
}

impl QuestionType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::OpenText => "open_text",
            Self::SingleChoice => "single_choice",
            Self::MultipleChoice => "multiple_choice",
            Self::TrueFalse => "true_false",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "open_text" => Some(Self::OpenText),
            "single_choice" => Some(Self::SingleChoice),
            "multiple_choice" => Some(Self::MultipleChoice),
            "true_false" => Some(Self::TrueFalse),
            _ => None,
        }
    }

    /// Whether answers pick from options (as opposed to free text).
    pub fn is_choice(self) -> bool {
        !matches!(self, Self::OpenText)
    }

    /// Whether exactly one option may be picked.
    pub fn is_single_pick(self) -> bool {
        matches!(self, Self::SingleChoice | Self::TrueFalse)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct QuestionOption {
    pub id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Question {
    pub id: String,
    pub position: i64,
    pub prompt: String,
    #[serde(rename = "type")]
    pub question_type: QuestionType,
    pub options: Vec<QuestionOption>,
    /// How the question's results are presented. Independent of the question type.
    pub effect_id: String,
}

/// A question as submitted by the host, before validation.
#[derive(Debug, Clone, Deserialize)]
pub struct QuestionInput {
    pub prompt: String,
    #[serde(rename = "type")]
    pub question_type: QuestionType,
    #[serde(default)]
    pub options: Vec<String>,
    pub effect_id: String,
}

/// A validated question, ready to be stored. Option labels are final (including the
/// generated True/False pair).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QuestionSpec {
    pub prompt: String,
    pub question_type: QuestionType,
    pub options: Vec<String>,
    pub effect_id: String,
}

/// Effects are presentations provided by the frontend; the backend stores the id as an opaque
/// reference and only checks that it is a well-formed slug.
pub fn validate_effect_id(value: &str) -> Result<String> {
    let valid = !value.is_empty()
        && value.len() <= MAX_EFFECT_ID
        && value.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_'
        });
    if valid {
        Ok(value.to_owned())
    } else {
        Err(Error::Invalid("invalid_effect"))
    }
}

impl QuestionInput {
    pub fn validate(self) -> Result<QuestionSpec> {
        let prompt = text::required(&self.prompt, MAX_PROMPT, "invalid_prompt")?;
        let effect_id = validate_effect_id(&self.effect_id)?;
        let options = match self.question_type {
            QuestionType::OpenText | QuestionType::TrueFalse if !self.options.is_empty() => {
                return Err(Error::Invalid("options_not_allowed"));
            }
            QuestionType::OpenText => Vec::new(),
            QuestionType::TrueFalse => TRUE_FALSE_OPTIONS.map(str::to_owned).to_vec(),
            QuestionType::SingleChoice | QuestionType::MultipleChoice => {
                validate_options(&self.options)?
            }
        };
        Ok(QuestionSpec {
            prompt,
            question_type: self.question_type,
            options,
            effect_id,
        })
    }
}

fn validate_options(options: &[String]) -> Result<Vec<String>> {
    if !(MIN_OPTIONS..=MAX_OPTIONS).contains(&options.len()) {
        return Err(Error::Invalid("invalid_option_count"));
    }
    let mut seen = HashSet::new();
    options
        .iter()
        .map(|option| {
            let label = text::required(option, MAX_OPTION, "invalid_option")?;
            if !seen.insert(text::grouping_key(&label)) {
                return Err(Error::Invalid("duplicate_option"));
            }
            Ok(label)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(question_type: QuestionType, options: &[&str]) -> QuestionInput {
        QuestionInput {
            prompt: " Why? ".into(),
            question_type,
            options: options.iter().map(|option| option.to_string()).collect(),
            effect_id: "blocks".into(),
        }
    }

    #[test]
    fn type_round_trips() {
        for kind in [
            QuestionType::OpenText,
            QuestionType::SingleChoice,
            QuestionType::MultipleChoice,
            QuestionType::TrueFalse,
        ] {
            assert_eq!(QuestionType::parse(kind.as_str()), Some(kind));
        }
    }

    #[test]
    fn open_text_has_no_options() {
        let spec = input(QuestionType::OpenText, &[]).validate().unwrap();
        assert_eq!(spec.prompt, "Why?");
        assert!(spec.options.is_empty());
        assert_eq!(
            input(QuestionType::OpenText, &["a"]).validate(),
            Err(Error::Invalid("options_not_allowed"))
        );
    }

    #[test]
    fn true_false_generates_options() {
        let spec = input(QuestionType::TrueFalse, &[]).validate().unwrap();
        assert_eq!(spec.options, ["True", "False"]);
        assert_eq!(
            input(QuestionType::TrueFalse, &["Yes", "No"]).validate(),
            Err(Error::Invalid("options_not_allowed"))
        );
    }

    #[test]
    fn choice_options_are_checked() {
        let spec = input(QuestionType::SingleChoice, &[" A ", "B"])
            .validate()
            .unwrap();
        assert_eq!(spec.options, ["A", "B"]);
        assert_eq!(
            input(QuestionType::MultipleChoice, &["only"]).validate(),
            Err(Error::Invalid("invalid_option_count"))
        );
        assert_eq!(
            input(QuestionType::MultipleChoice, &["Yes", " yes "]).validate(),
            Err(Error::Invalid("duplicate_option"))
        );
        assert_eq!(
            input(QuestionType::SingleChoice, &["A", " "]).validate(),
            Err(Error::Invalid("invalid_option"))
        );
        let longest = "x".repeat(MAX_OPTION);
        assert!(
            input(QuestionType::SingleChoice, &["A", &longest])
                .validate()
                .is_ok()
        );
        let too_long = "x".repeat(MAX_OPTION + 1);
        assert_eq!(
            input(QuestionType::SingleChoice, &["A", &too_long]).validate(),
            Err(Error::Invalid("invalid_option"))
        );
    }

    #[test]
    fn prompt_is_required() {
        let mut blank = input(QuestionType::OpenText, &[]);
        blank.prompt = "  ".into();
        assert_eq!(blank.validate(), Err(Error::Invalid("invalid_prompt")));
    }

    #[test]
    fn effect_id_is_an_opaque_slug() {
        assert_eq!(validate_effect_id("bars").unwrap(), "bars");
        assert!(validate_effect_id("word-cloud_2").is_ok());
        for bad in ["", "Bars", "a b", "x/y", &"a".repeat(65)] {
            assert_eq!(
                validate_effect_id(bad),
                Err(Error::Invalid("invalid_effect"))
            );
        }
        let mut input = input(QuestionType::SingleChoice, &["A", "B"]);
        input.effect_id = "Not Valid".into();
        assert_eq!(input.validate(), Err(Error::Invalid("invalid_effect")));
    }
}
