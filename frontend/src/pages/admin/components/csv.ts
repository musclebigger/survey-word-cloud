import type { BoardDetail, QuestionResults } from '../../../lib/types';

/** Downloads the board's results as CSV (UTF-8 with BOM so Excel reads it correctly). */
export function exportResultsCsv(board: BoardDetail, results: readonly QuestionResults[]) {
  const quote = (value: unknown) => '"' + String(value).replaceAll('"', '""') + '"';
  const rows: unknown[][] = [['question_no', 'question', 'type', 'rank', 'answer', 'count', 'share', 'question_responses']];
  board.questions.forEach((question, index) => {
    const result = results.find((entry) => entry.question_id === question.id);
    const total = result?.submission_count ?? 0;
    const items = result?.items ?? [];
    items.forEach((item, rank) => rows.push([index + 1, question.prompt, question.type, rank + 1, item.label, item.count, item.share.toFixed(4), total]));
    if (!items.length) rows.push([index + 1, question.prompt, question.type, '', '', 0, '', total]);
  });
  const csv = '﻿' + rows.map((row) => row.map(quote).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `word-rise-${board.title.replace(/[^\w-]+/g, '-').slice(0, 40) || board.id.slice(0, 8)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
