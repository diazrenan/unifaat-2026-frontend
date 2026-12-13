import type { Task } from "../types";

type Props = {
  task: Task;
  onToggle: (id: number) => void;
  onDelete: (id: number) => void;
};

export default function TaskItem({ task, onToggle, onDelete }: Props) {
  const handleToggle = () => {
    onToggle(task.id);
  };

  const handleDelete = () => {
    onDelete(task.id);
  };

  const taskClassName = task.isDone ? "task-name is-done" : "task-name";

  return (
    <li className="task-item">
      <button type="button" className={taskClassName} onClick={handleToggle}>
        {task.name}
      </button>
      <button type="button" className="task-delete" onClick={handleDelete}>
        Excluir
      </button>
    </li>
  );
}
