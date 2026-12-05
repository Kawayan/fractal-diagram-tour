export function setInputRange(input, { min, max }) {
  input.min = min;
  input.max = max;
}

export function setSelectChoices(select, choices) {
  select.replaceChildren(...Object.entries(choices).map(([value, label]) => new Option(label, value)));
}
