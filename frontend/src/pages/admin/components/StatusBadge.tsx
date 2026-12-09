import type { BoardStatus } from '../../../lib/types';
import { STATUS_LABELS } from './labels';

export function StatusBadge({ status }: { status: BoardStatus }) {
  return <span className={'badge ' + status}>{STATUS_LABELS[status]}</span>;
}
