import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

type Props = {
  onAdd: (name: string) => void;
};

export default function TaskForm({ onAdd }: Props) {
  const [name, setName] = useState<string>("");

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    setName(event.target.value);
  };

  const handleAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const trimmedName = name.trim();

    if (trimmedName === "") {
      return;
    }

    onAdd(trimmedName);
    setName("");
  };

  return (
    <form className="task-form" onSubmit={handleAdd}>
      <input
        type="text"
        placeholder="Nome da task"
        value={name}
        onChange={handleNameChange}
      />
      <button type="submit">Adicionar</button>
    </form>
  );
}
