import { useState, type FormEvent } from "react";
import { textCharacters } from "../textLimits";
export function LimitedTextField({
  name,
  label,
  value,
  onChange,
  limit,
}: {
  name: "title" | "category" | "note";
  label: string;
  value: string;
  onChange?: (value: string) => void;
  limit: number;
}) {
  const [overLimit, setOverLimit] = useState(false);
  const hintId = `task-${name}-limit`;
  const props = {
    name,
    defaultValue: value,
    "aria-describedby": overLimit ? hintId : undefined,
    onInput(event: FormEvent<HTMLInputElement | HTMLTextAreaElement>) {
      const field = event.currentTarget;
      const characters = textCharacters(field.value);
      const tooLong = characters.length > limit;
      setOverLimit(tooLong);
      if (tooLong) {
        // Older titles may exceed the limit. Allow shortening them incrementally.
        const oldLength = name === "title" ? textCharacters(value).length : 0;
        if (oldLength <= limit)
          field.value = characters.slice(0, limit).join("");
        else if (characters.length > oldLength) field.value = value;
      }
      onChange?.(field.value);
    },
  };
  return (
    <>
      <label data-field={name}>
        {label}
        {name === "note" ? (
          <textarea {...props} rows={3} />
        ) : (
          <input
            {...props}
            required={name === "title"}
            autoFocus={name === "title"}
          />
        )}
      </label>
      {overLimit && (
        <small id={hintId} className="field-limit" role="status">
          Максимальная длина — {limit} символов.
        </small>
      )}
    </>
  );
}
