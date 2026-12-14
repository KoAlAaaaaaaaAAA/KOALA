import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { MAX_ANSWER_TEXT_LENGTH } from '../submission-file.js';

/** POST /api/tasks/:taskId/submissions – pola formularza (multipart lub JSON). */
export class CreateSubmissionDto {
  /** Odpowiedź tekstowa; plik przychodzi osobno w polu `file`. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  })
  @IsString({ message: 'Odpowiedź musi być tekstem.' })
  @MaxLength(MAX_ANSWER_TEXT_LENGTH, {
    message: `Odpowiedź może mieć najwyżej ${MAX_ANSWER_TEXT_LENGTH} znaków.`,
  })
  answerText?: string;
}
