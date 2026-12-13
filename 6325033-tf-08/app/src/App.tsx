import { useState } from "react";
import type { Filter, Task } from "./types";
import TaskForm from "./components/TaskForm";
import TaskList from "./components/TaskList";
import "./App.css";

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [nextId, setNextId] = useState<number>(1);

  const handleAddTask = (name: string) => {
    const newTask: Task = { id: nextId, name, isDone: false };

    setTasks((current) => [...current, newTask]);
    setNextId((current) => current + 1);
  };

  const handleToggleTask = (id: number) => {
    setTasks((current) =>
      current.map((task) => {
        if (task.id === id) {
          return { ...task, isDone: !task.isDone };
        }

        return task;
      }),
    );
  };

  const handleDeleteTask = (id: number) => {
    setTasks((current) => current.filter((task) => task.id !== id));
  };

  const handleShowAll = () => {
    setFilter("all");
  };

  const handleShowPending = () => {
    setFilter("pending");
  };

  const handleShowDone = () => {
    setFilter("done");
  };

  const filteredTasks = tasks.filter((task) => {
    if (filter === "pending") {
      return !task.isDone;
    }

    if (filter === "done") {
      return task.isDone;
    }

    return true;
  });

  const pendingCount = tasks.filter((task) => !task.isDone).length;

  const allClassName = filter === "all" ? "filter-button is-active" : "filter-button";
  const pendingClassName =
    filter === "pending" ? "filter-button is-active" : "filter-button";
  const doneClassName = filter === "done" ? "filter-button is-active" : "filter-button";

  return (
    <main className="app">
      <h1>Tasks</h1>

      <TaskForm onAdd={handleAddTask} />

      <div className="filters">
        <button type="button" className={allClassName} onClick={handleShowAll}>
          Todas
        </button>
        <button type="button" className={pendingClassName} onClick={handleShowPending}>
          Pendentes
        </button>
        <button type="button" className={doneClassName} onClick={handleShowDone}>
          Feitas
        </button>
      </div>

      <p className="pending-count">{pendingCount} pendente(s)</p>

      <TaskList
        tasks={filteredTasks}
        onToggle={handleToggleTask}
        onDelete={handleDeleteTask}
      />
    </main>
  );
}
