import React, { useEffect, useMemo, useRef, useState } from "react";
import { ADMIN_MESSAGES, AI_REWRITE_STYLES } from "../constants/messages";
import { ROLE_CHILD } from "../constants/roles";
import { useUser } from "../context/UserContext";
import { useGroqRewrite } from "../hooks/useGroqRewrite";
import { getErrorMessage } from "../utils/errors";
import ChangePinPanel from "../components/ChangePinPanel";
import DataPrivacyPanel from "../components/DataPrivacyPanel";
import FamilyGoalCard from "../components/FamilyGoalCard";
import QuietHoursSettings from "../components/QuietHoursSettings";
import RecurringTasksPanel from "../components/RecurringTasksPanel";
import { buildIcs, downloadTextFile } from "../utils/calendar";
import WeeklyOverview from "../components/WeeklyOverview";
import WishInbox from "../components/WishInbox";

const AI_STYLE_STORAGE_KEY = "familyquest.aiRewriteStyle";

const initialTaskForm = {
  title: "",
  description: "",
  xp: 10,
  gold: 0,
  is_daily: false,
  requires_proof: false,
  due_date: "",
  due_time: "",
  user_id: "",
  recurrence: null,
  recurrence_days: "",
};

const initialRewardForm = {
  name: "",
  description: "",
  cost: 0,
};

const initialPlannerForm = {
  user_id: "",
  mode: "skola",
  goal: "zodpovednost",
};

const initialChallengeForm = {
  title: "",
  description: "",
  target: 30,
  bonus_xp: 80,
  bonus_gold: 20,
  days: 14,
};

function getTodayDateKey() {
  return toDateKey(new Date());
}

function createInitialFamilyPlannerForm() {
  return {
    goal: "zodpovednost",
    tasks_per_child: 3,
    categories: ["domacnost", "samostatnost", "pohyb"],
    start_date: getTodayDateKey(),
    repeat_same_tasks_all_week: false,
  };
}

function getInitialRewriteStyle() {
  if (typeof window === "undefined") {
    return AI_REWRITE_STYLES[0].id;
  }

  const savedStyle = window.localStorage.getItem(AI_STYLE_STORAGE_KEY);
  const knownStyle = AI_REWRITE_STYLES.find((style) => style.id === savedStyle);
  return knownStyle ? knownStyle.id : AI_REWRITE_STYLES[0].id;
}

function toDateKey(value) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getWeekdayLabel(dateKey) {
  const date = new Date(`${dateKey}T12:00:00`);
  return date.toLocaleDateString("cs-CZ", { weekday: "short" });
}

function getPlanningWeek(dateKey) {
  const baseDate = new Date(`${dateKey}T12:00:00`);
  return Array.from({ length: 7 }, (_, idx) => {
    const nextDate = new Date(baseDate);
    nextDate.setDate(baseDate.getDate() + idx);
    const key = toDateKey(nextDate);
    return {
      key,
      label: getWeekdayLabel(key),
      day: key.slice(8, 10),
    };
  });
}


const ADMIN_TABS = [
  { id: "overview", label: "Přehled", icon: "📊" },
  { id: "tasks", label: "Úkoly", icon: "🎯" },
  { id: "rewards", label: "Odměny", icon: "🎁" },
  { id: "family", label: "Rodina", icon: "🛡️" },
];

function ChildAgeField({ api, childId, childName, initialAge, onSaved }) {
  const [value, setValue] = useState(initialAge ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setValue(initialAge ?? "");
  }, [initialAge]);

  async function handleSave() {
    const age = Number(value);
    if (!Number.isInteger(age) || age < 3 || age > 18) {
      setSaveError("Zadej věk v rozmezí 3 až 18 let.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      await api(`/users/${childId}`, { method: "PUT", body: { age } });
      onSaved(age);
    } catch (error) {
      setSaveError(getErrorMessage(error, "Věk se nepodařilo uložit."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-3 flex flex-wrap items-end gap-2">
      <label className="text-xs font-semibold text-fuchsia-200">
        Věk
        <input
          type="number"
          min="3"
          max="18"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-label={`Věk dítěte ${childName}`}
          className="mt-1 block w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-cyan-400"
        />
      </label>
      <button
        type="button"
        onClick={handleSave}
        disabled={saving}
        className="rounded-xl border border-fuchsia-400/40 bg-fuchsia-400/10 px-3 py-2 text-sm font-semibold text-fuchsia-100 transition hover:bg-fuchsia-400/20 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {saving ? "Ukládám..." : "Uložit věk"}
      </button>
      {saveError ? <p className="w-full text-xs text-rose-300">{saveError}</p> : null}
    </div>
  );
}

const SEASONAL_EVENT_DEFAULTS = { target: 60, bonus_xp: 120, bonus_gold: 40, days: 14 };
const SEASON_EVENT_LABELS = {
  jaro: "Jarní event",
  leto: "Letní event",
  podzim: "Podzimní event",
  zima: "Zimní event",
};

function getCurrentSeasonKey(date = new Date()) {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) return "jaro";
  if (month >= 6 && month <= 8) return "leto";
  if (month >= 9 && month <= 11) return "podzim";
  return "zima";
}

function Admin({
  user,
  tasks,
  rewards,
  engagementSummary,
  onApproveTask,
  onDataChanged,
}) {
  const { api } = useUser();
  const loadUsersRequestIdRef = useRef(0);
  const [adminTab, setAdminTab] = useState("overview");
  const [users, setUsers] = useState([]);
  const [family, setFamily] = useState(null);
  const [taskForm, setTaskForm] = useState(initialTaskForm);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [taskAssigneeIds, setTaskAssigneeIds] = useState([]);
  const [taskSuggestion, setTaskSuggestion] = useState(null);
  const [rewriteStyle, setRewriteStyle] = useState(getInitialRewriteStyle);
  const [rewardForm, setRewardForm] = useState(initialRewardForm);
  const [editingRewardId, setEditingRewardId] = useState(null);
  const [rewardSuggestion, setRewardSuggestion] = useState(null);
  const [plannerForm, setPlannerForm] = useState(initialPlannerForm);
  const [plannerTasks, setPlannerTasks] = useState([]);
  const [selectedPlannerTasks, setSelectedPlannerTasks] = useState(new Set());
  const [familyPlannerForm, setFamilyPlannerForm] = useState(createInitialFamilyPlannerForm);
  const [familyPlannerChildren, setFamilyPlannerChildren] = useState([]);
  const [selectedFamilyPlannerTasks, setSelectedFamilyPlannerTasks] = useState(new Set());
  const [familyPlannerSchedule, setFamilyPlannerSchedule] = useState({});
  const [generatingFamilyPlanner, setGeneratingFamilyPlanner] = useState(false);
  const [applyingFamilyPlanner, setApplyingFamilyPlanner] = useState(false);
  const [challenges, setChallenges] = useState([]);
  const [challengeForm, setChallengeForm] = useState(initialChallengeForm);
  const [creatingChallenge, setCreatingChallenge] = useState(false);
  const [creatingSeasonalChallenge, setCreatingSeasonalChallenge] = useState(false);
  const [deletingChallengeId, setDeletingChallengeId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [submittingReward, setSubmittingReward] = useState(false);
  const [generatingPlanner, setGeneratingPlanner] = useState(false);
  const [applyingPlanner, setApplyingPlanner] = useState(false);
  const [rewritingTask, setRewritingTask] = useState(false);
  const [rewritingReward, setRewritingReward] = useState(false);
  const [taskStatusFilter, setTaskStatusFilter] = useState("all");
  const [taskChildFilter, setTaskChildFilter] = useState("all");
  const [taskDateFilter, setTaskDateFilter] = useState("all");
  const [busyTaskId, setBusyTaskId] = useState(null);
  const [busyRewardId, setBusyRewardId] = useState(null);
  const [busyMemberId, setBusyMemberId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const { rewriteTask, rewriteReward } = useGroqRewrite();

  const weekCalendar = useMemo(() => {
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(start);
      d.setDate(start.getDate() + idx);
      const key = toDateKey(d);
      return {
        key,
        label: getWeekdayLabel(key),
        day: key.slice(8, 10),
      };
    });
  }, []);

  const planningWeek = useMemo(
    () => getPlanningWeek(familyPlannerForm.start_date || getTodayDateKey()),
    [familyPlannerForm.start_date]
  );

  const players = useMemo(() => users.filter((member) => member.role === ROLE_CHILD), [users]);
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (taskStatusFilter === "pending" && task.is_completed) {
        return false;
      }
      if (taskStatusFilter === "completed" && !task.approved) {
        return false;
      }
      if (taskStatusFilter === "approval" && (!task.is_completed || task.approved)) {
        return false;
      }
      if (taskChildFilter !== "all" && String(task.user_id) !== String(taskChildFilter)) {
        return false;
      }
      if (taskDateFilter !== "all") {
        if (!task.due_date || task.due_date !== taskDateFilter) {
          return false;
        }
      }
      return true;
    });
  }, [tasks, taskStatusFilter, taskChildFilter, taskDateFilter]);

  async function loadChallenges() {
    try {
      const challengeList = await api("/challenges/all");
      setChallenges(challengeList || []);
    } catch {
      setChallenges([]);
    }
  }

  async function loadUsers() {
    const requestId = ++loadUsersRequestIdRef.current;
    setLoading(true);
    setError("");

    try {
      const [userList, familyData, challengeList] = await Promise.all([
        api("/users/"),
        api("/families/me"),
        api("/challenges/all"),
      ]);
      if (requestId !== loadUsersRequestIdRef.current) {
        // Novejsi pozadavek (napr. rychle prepnuti profilu) uz mezitim prevzal prioritu.
        return;
      }
      setUsers(userList);
      setFamily(familyData);
      setChallenges(challengeList || []);

      setTaskForm((current) => {
        if (current.user_id) {
          return current;
        }
        const firstPlayer = userList.find((member) => member.role === ROLE_CHILD);
        return firstPlayer ? { ...current, user_id: String(firstPlayer.id) } : current;
      });
      setTaskAssigneeIds((current) => {
        if (current.length > 0) {
          return current;
        }
        const firstPlayer = userList.find((member) => member.role === ROLE_CHILD);
        return firstPlayer ? [String(firstPlayer.id)] : current;
      });
      setPlannerForm((current) => {
        if (current.user_id) {
          return current;
        }
        const firstPlayer = userList.find((member) => member.role === ROLE_CHILD);
        return firstPlayer ? { ...current, user_id: String(firstPlayer.id) } : current;
      });
    } catch (loadError) {
      if (requestId === loadUsersRequestIdRef.current) {
        setError(getErrorMessage(loadError, ADMIN_MESSAGES.loadError));
      }
    } finally {
      if (requestId === loadUsersRequestIdRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    loadUsers();
  }, [api]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    window.localStorage.setItem(AI_STYLE_STORAGE_KEY, rewriteStyle);
  }, [rewriteStyle]);

  function handleTaskChange(event) {
    const { name, value, type, checked } = event.target;
    setTaskForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function resetTaskEditor(preferredUserId) {
    const fallbackUserId = preferredUserId || (players[0] ? String(players[0].id) : "");
    setEditingTaskId(null);
    setTaskSuggestion(null);
    setTaskForm({
      ...initialTaskForm,
      user_id: fallbackUserId,
    });
    setTaskAssigneeIds(fallbackUserId ? [fallbackUserId] : []);
  }

  function toggleTaskAssignee(memberId) {
    setTaskAssigneeIds((current) =>
      current.includes(memberId) ? current.filter((id) => id !== memberId) : [...current, memberId]
    );
  }

  function toggleAllTaskAssignees() {
    const allIds = players.map((member) => String(member.id));
    setTaskAssigneeIds((current) => (allIds.length > 0 && allIds.every((id) => current.includes(id)) ? [] : allIds));
  }

  function handleStartTaskEdit(task) {
    setTaskFormOpen(true);
    setEditingTaskId(task.id);
    setTaskSuggestion(null);
    setTaskForm({
      title: task.title || "",
      description: task.description || "",
      xp: Number(task.xp ?? 10),
      gold: Number(task.gold ?? 0),
      is_daily: Boolean(task.is_daily),
      requires_proof: Boolean(task.requires_proof),
      due_date: task.due_date || "",
      due_time: task.due_time || "",
      user_id: task.user_id ? String(task.user_id) : "",
      recurrence: task.recurrence || "",
      recurrence_days: task.recurrence_days || "",
    });
    document.getElementById("task-create")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function handleCloseNewTask() {
    resetTaskEditor(taskForm.user_id);
    setTaskFormOpen(false);
    setMessage("");
    setError("");
  }

  function handleCancelTaskEdit() {
    resetTaskEditor(taskForm.user_id);
    setMessage("Režim úpravy úkolu byl zrušen.");
    setError("");
  }

  function handleRewardChange(event) {
    const { name, value } = event.target;
    setRewardForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function handlePlannerChange(event) {
    const { name, value } = event.target;
    setPlannerForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function handleFamilyPlannerChange(event) {
    const { name, value, type, checked } = event.target;
    setFamilyPlannerForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function toggleFamilyPlannerCategory(category) {
    setFamilyPlannerForm((current) => {
      const selected = current.categories || [];
      const next = selected.includes(category)
        ? selected.filter((item) => item !== category)
        : [...selected, category];
      return { ...current, categories: next };
    });
  }

  function handleFamilyPlannerScheduleChange(key, value) {
    setFamilyPlannerSchedule((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function handleChallengeChange(event) {
    const { name, value } = event.target;
    setChallengeForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  function handleToggleFamilyPlannerTask(key) {
    setSelectedFamilyPlannerTasks((current) => {
      const updated = new Set(current);
      if (updated.has(key)) {
        updated.delete(key);
      } else {
        updated.add(key);
      }
      return updated;
    });
  }

  function handleToggleAllFamilyPlannerTasks(checked) {
    if (!checked) {
      setSelectedFamilyPlannerTasks(new Set());
      return;
    }
    const allKeys = [];
    familyPlannerChildren.forEach((child) => {
      (child.tasks || []).forEach((_, idx) => {
        allKeys.push(`${child.user_id}:${idx}`);
      });
    });
    setSelectedFamilyPlannerTasks(new Set(allKeys));
  }

  function handleTogglePlannerTask(index) {
    setSelectedPlannerTasks((current) => {
      const updated = new Set(current);
      if (updated.has(index)) {
        updated.delete(index);
      } else {
        updated.add(index);
      }
      return updated;
    });
  }

  function handleToggleAllPlannerTasks(checked) {
    if (checked) {
      setSelectedPlannerTasks(new Set(plannerTasks.map((_, idx) => idx)));
    } else {
      setSelectedPlannerTasks(new Set());
    }
  }

  async function handleGeneratePlanner() {
    if (!plannerForm.user_id) {
      setError("Nejdřív vyber dítě pro AI plán.");
      return;
    }

    setGeneratingPlanner(true);
    setError("");
    setMessage("");

    try {
      const selectedChild = players.find((member) => String(member.id) === String(plannerForm.user_id));
      const response = await api("/ai/plan-weekly", {
        method: "POST",
        body: {
          child_name: selectedChild?.username || "Dítě",
          mode: plannerForm.mode,
          goal: plannerForm.goal,
          style: rewriteStyle,
        },
      });
      setPlannerTasks(response.tasks || []);
      setMessage("AI plán je připraven. Zkontroluj ho a klikni na použít plán.");
    } catch (plannerError) {
      setError(getErrorMessage(plannerError, "AI plán se nepodařilo vygenerovat."));
    } finally {
      setGeneratingPlanner(false);
    }
  }

  async function handleApplyPlanner() {
    if (!plannerForm.user_id || plannerTasks.length === 0) {
      setError("Nejdřív vygeneruj AI plán.");
      return;
    }

    if (selectedPlannerTasks.size === 0) {
      setError("Vyber alespoň jednu misi z AI plánu.");
      return;
    }

    setApplyingPlanner(true);
    setError("");
    setMessage("");

    try {
      const selectedTasks = Array.from(selectedPlannerTasks).map((idx) => plannerTasks[idx]);
      const tasksPayload = selectedTasks.map((item) => ({
        title: item.title,
        description: item.description,
        xp: Number(item.xp || 10),
        gold: Number(item.gold || 5),
        is_daily: Boolean(item.is_daily),
        requires_proof: Boolean(item.requires_proof),
        user_id: Number(plannerForm.user_id),
      }));

      await api("/tasks/bulk/create", {
        method: "POST",
        body: {
          tasks: tasksPayload,
        },
      });

      setPlannerTasks([]);
      setSelectedPlannerTasks(new Set());
      setMessage(`AI plán byl aplikován. ${selectedTasks.length} misí je vytvořeno.`);
      await loadUsers();
      await onDataChanged();
      await loadChallenges();
    } catch (applyError) {
      setError(getErrorMessage(applyError, "AI plán se nepodařilo použít."));
    } finally {
      setApplyingPlanner(false);
    }
  }

  async function handleGenerateFamilyPlanner() {
    setGeneratingFamilyPlanner(true);
    setError("");
    setMessage("");

    try {
      const response = await api("/ai/plan-family-daily", {
        method: "POST",
        body: {
          goal: familyPlannerForm.goal,
          style: "konkretne",
          tasks_per_child: Number(familyPlannerForm.tasks_per_child || 3),
          categories: familyPlannerForm.categories,
        },
      });
      const children = response.children || [];
      setFamilyPlannerChildren(children);
      if (response.ai_enabled === false) {
        setMessage("AI není na serveru zapnutá (chybí GROQ_API_KEY). Úkoly jsou ze šablon podle věku.");
      }
      const preselect = [];
      const nextSchedule = {};
      children.forEach((child) => {
        (child.tasks || []).forEach((_, idx) => {
          const key = `${child.user_id}:${idx}`;
          preselect.push(key);
          nextSchedule[key] = familyPlannerForm.start_date || getTodayDateKey();
        });
      });
      setFamilyPlannerSchedule(nextSchedule);
      setSelectedFamilyPlannerTasks(new Set(preselect));
      setMessage("AI denní plán pro celou rodinu je připraven.");
    } catch (plannerError) {
      setError(getErrorMessage(plannerError, "AI denní plán se nepodařilo vygenerovat."));
    } finally {
      setGeneratingFamilyPlanner(false);
    }
  }

  async function handleApplyFamilyPlanner() {
    if (familyPlannerChildren.length === 0) {
      setError("Nejdřív vygeneruj rodinný AI plán.");
      return;
    }
    if (selectedFamilyPlannerTasks.size === 0) {
      setError("Vyber alespoň jeden úkol z rodinného plánu.");
      return;
    }

    setApplyingFamilyPlanner(true);
    setError("");
    setMessage("");

    try {
      const payload = [];
      familyPlannerChildren.forEach((child) => {
        (child.tasks || []).forEach((task, idx) => {
          const key = `${child.user_id}:${idx}`;
          if (!selectedFamilyPlannerTasks.has(key)) {
            return;
          }
          const scheduledDates = familyPlannerForm.repeat_same_tasks_all_week
            ? planningWeek.map((entry) => entry.key)
            : [familyPlannerSchedule[key] || familyPlannerForm.start_date || getTodayDateKey()];

          scheduledDates.forEach((dueDate) => {
            payload.push({
              title: task.title,
              description: task.description,
              xp: Number(task.xp || 10),
              gold: Number(task.gold || 0),
              is_daily: false,
              requires_proof: Boolean(task.requires_proof),
              user_id: Number(child.user_id),
              due_date: dueDate,
            });
          });
        });
      });

      await api("/tasks/bulk/create", {
        method: "POST",
        body: { tasks: payload },
      });

      setMessage(`Rodinný AI plán aplikován. Vytvořeno ${payload.length} úkolů.`);
      setFamilyPlannerChildren([]);
      setSelectedFamilyPlannerTasks(new Set());
      setFamilyPlannerSchedule({});
      await loadUsers();
      await onDataChanged();
      await loadChallenges();
    } catch (applyError) {
      setError(getErrorMessage(applyError, "Rodinný AI plán se nepodařilo použít."));
    } finally {
      setApplyingFamilyPlanner(false);
    }
  }

  async function handleCreateChallenge(event) {
    event.preventDefault();
    setCreatingChallenge(true);
    setError("");
    setMessage("");

    try {
      await api("/challenges/", {
        method: "POST",
        body: {
          title: challengeForm.title.trim(),
          description: challengeForm.description.trim(),
          target: Number(challengeForm.target),
          bonus_xp: Number(challengeForm.bonus_xp),
          bonus_gold: Number(challengeForm.bonus_gold),
          days: Number(challengeForm.days),
        },
      });
      setChallengeForm(initialChallengeForm);
      await loadChallenges();
      setMessage("Rodinná výzva byla vytvořena.");
    } catch (challengeError) {
      setError(getErrorMessage(challengeError, "Rodinnou výzvu se nepodařilo vytvořit."));
    } finally {
      setCreatingChallenge(false);
    }
  }

  async function handleCreateSeasonalChallenge() {
    setCreatingSeasonalChallenge(true);
    setError("");
    setMessage("");

    try {
      await api("/challenges/seasonal", {
        method: "POST",
        body: { ...SEASONAL_EVENT_DEFAULTS },
      });
      await loadChallenges();
      setMessage("Sezónní event byl vytvořen.");
    } catch (seasonError) {
      setError(getErrorMessage(seasonError, "Sezónní event se nepodařilo vytvořit."));
    } finally {
      setCreatingSeasonalChallenge(false);
    }
  }

  async function handleDeleteChallenge(challengeId) {
    const challenge = challenges.find((item) => item.id === challengeId);
    const challengeName = challenge?.title || "tuto výzvu";
    if (!window.confirm(`Opravdu smazat výzvu "${challengeName}"?`)) {
      return;
    }
    setDeletingChallengeId(challengeId);
    setError("");
    setMessage("");

    try {
      await api(`/challenges/${challengeId}`, { method: "DELETE" });
      await loadChallenges();
      setMessage("Výzva byla smazána.");
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, "Výzvu se nepodařilo smazat."));
    } finally {
      setDeletingChallengeId(null);
    }
  }

  async function handleCreateTask(event) {
    event.preventDefault();
    if (!editingTaskId && taskAssigneeIds.length === 0) {
      setError("Vyber alespoň jedno dítě.");
      return;
    }
    setSubmittingTask(true);
    setError("");
    setMessage("");

    try {
      const body = {
        title: taskForm.title.trim(),
        description: taskForm.description.trim(),
        xp: Number(taskForm.xp),
        gold: Number(taskForm.gold),
        is_daily: taskForm.is_daily,
        requires_proof: Boolean(taskForm.requires_proof),
        due_date: taskForm.due_date || null,
        due_time: taskForm.due_time.trim() || null,
        recurrence: taskForm.recurrence || null,
        recurrence_days: taskForm.recurrence_days || null,
        user_id: Number(taskForm.user_id),
      };

      if (editingTaskId) {
        await api(`/tasks/${editingTaskId}`, {
          method: "PUT",
          body,
        });
        setMessage(ADMIN_MESSAGES.updateTaskSuccess);
      } else {
        const { user_id: unusedUserId, ...sharedFields } = body;
        const tasksForChildren = taskAssigneeIds.map((id) => ({ ...sharedFields, user_id: Number(id) }));
        await api("/tasks/bulk/create", {
          method: "POST",
          body: { tasks: tasksForChildren },
        });
        setMessage(
          tasksForChildren.length > 1
            ? `Úkol byl vytvořen pro ${tasksForChildren.length} dětí.`
            : ADMIN_MESSAGES.createTaskSuccess
        );
      }

      resetTaskEditor(taskForm.user_id);
      // Po uložení formulář zavřeme, aby na telefonu nezakrýval spodní menu.
      setTaskFormOpen(false);
      if (!editingTaskId) {
        await loadUsers();
      }
      await onDataChanged();
    } catch (createError) {
      setError(
        getErrorMessage(
          createError,
          editingTaskId ? ADMIN_MESSAGES.updateTaskError : ADMIN_MESSAGES.createTaskError
        )
      );
    } finally {
      setSubmittingTask(false);
    }
  }

  async function handleRewriteTask() {
    const description = taskForm.description.trim();
    if (!description) {
      setMessage("");
      setError(ADMIN_MESSAGES.rewriteTaskMissingDescription);
      return;
    }

    setRewritingTask(true);
    setError("");
    setMessage("");
    setTaskSuggestion(null);

    try {
      const response = await rewriteTask(description, rewriteStyle);
      if (!response) {
        setError(ADMIN_MESSAGES.rewriteTaskError);
        return;
      }

      setTaskSuggestion({
        title: response.herni_nazev || "",
        xp: response.xp,
        style: response.style || rewriteStyle,
      });
      setMessage(ADMIN_MESSAGES.rewriteTaskSuccess);
    } finally {
      setRewritingTask(false);
    }
  }

  function applyTaskSuggestion(mode) {
    if (!taskSuggestion) {
      return;
    }

    setTaskForm((current) => ({
      ...current,
      title:
        mode === "title" || mode === "all"
          ? taskSuggestion.title || current.title
          : current.title,
      xp: mode === "xp" || mode === "all" ? taskSuggestion.xp ?? current.xp : current.xp,
    }));

    if (mode === "title") {
      setMessage(ADMIN_MESSAGES.applyAiTitleSuccess);
    } else if (mode === "xp") {
      setMessage(ADMIN_MESSAGES.applyAiXpSuccess);
    } else {
      setMessage(ADMIN_MESSAGES.applyAiAllSuccess);
    }
  }

  async function handleRewriteReward() {
    const description = rewardForm.description.trim();
    if (!description) {
      setMessage("");
      setError(ADMIN_MESSAGES.rewriteRewardMissingDescription);
      return;
    }

    setRewritingReward(true);
    setError("");
    setMessage("");
    setRewardSuggestion(null);

    try {
      const response = await rewriteReward(description, rewriteStyle);
      if (!response) {
        setError(ADMIN_MESSAGES.rewriteRewardError);
        return;
      }

      setRewardSuggestion({
        name: response.nazev_odmeny || "",
        cost: response.cost,
        style: response.style || rewriteStyle,
      });
      setMessage(ADMIN_MESSAGES.rewriteRewardSuccess);
    } finally {
      setRewritingReward(false);
    }
  }

  function applyRewardSuggestion(mode) {
    if (!rewardSuggestion) {
      return;
    }

    setRewardForm((current) => ({
      ...current,
      name:
        mode === "name" || mode === "all" ? rewardSuggestion.name || current.name : current.name,
      cost:
        mode === "cost" || mode === "all" ? rewardSuggestion.cost ?? current.cost : current.cost,
    }));

    if (mode === "name") {
      setMessage(ADMIN_MESSAGES.applyAiRewardNameSuccess);
    } else if (mode === "cost") {
      setMessage(ADMIN_MESSAGES.applyAiRewardCostSuccess);
    } else {
      setMessage(ADMIN_MESSAGES.applyAiRewardAllSuccess);
    }
  }

  async function handleCreateReward(event) {
    event.preventDefault();
    setSubmittingReward(true);
    setError("");
    setMessage("");

    try {
      const rewardBody = {
        name: rewardForm.name.trim(),
        description: rewardForm.description.trim(),
        cost: Number(rewardForm.cost),
      };
      if (editingRewardId) {
        await api(`/rewards/${editingRewardId}`, { method: "PUT", body: rewardBody });
        setMessage("Odměna byla upravena.");
      } else {
        await api("/rewards/", { method: "POST", body: rewardBody });
        setMessage(ADMIN_MESSAGES.createRewardSuccess);
      }
      setRewardForm(initialRewardForm);
      setEditingRewardId(null);
      setRewardSuggestion(null);
      await onDataChanged();
    } catch (createError) {
      setError(
        getErrorMessage(
          createError,
          editingRewardId ? "Odměnu se nepodařilo upravit." : ADMIN_MESSAGES.createRewardError
        )
      );
    } finally {
      setSubmittingReward(false);
    }
  }

  function handleStartRewardEdit(reward) {
    setEditingRewardId(reward.id);
    setRewardSuggestion(null);
    setRewardForm({
      name: reward.name || "",
      description: reward.description || "",
      cost: reward.cost ?? 0,
    });
    setError("");
    setMessage("");
    document.getElementById("reward-create")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function handleCancelRewardEdit() {
    setEditingRewardId(null);
    setRewardForm(initialRewardForm);
    setRewardSuggestion(null);
    setError("");
    setMessage("");
  }

  async function handleDeleteTask(taskId) {
    const task = tasks.find((item) => item.id === taskId);
    const taskName = task?.title || "tento úkol";
    if (!window.confirm(`Opravdu smazat úkol "${taskName}"?`)) {
      return;
    }
    setBusyTaskId(taskId);
    setError("");
    setMessage("");

    try {
      await api(`/tasks/${taskId}`, { method: "DELETE" });
      setMessage(ADMIN_MESSAGES.deleteTaskSuccess);
      await loadUsers();
      await onDataChanged();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, ADMIN_MESSAGES.deleteTaskError));
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDeleteReward(rewardId) {
    const reward = rewards.find((item) => item.id === rewardId);
    const rewardName = reward?.name || "tuto odměnu";
    if (!window.confirm(`Opravdu smazat odměnu "${rewardName}"?`)) {
      return;
    }
    setBusyRewardId(rewardId);
    setError("");
    setMessage("");

    try {
      await api(`/rewards/${rewardId}`, { method: "DELETE" });
      setMessage(ADMIN_MESSAGES.deleteRewardSuccess);
      await onDataChanged();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, ADMIN_MESSAGES.deleteRewardError));
    } finally {
      setBusyRewardId(null);
    }
  }

  const pendingApprovalTasks = tasks.filter((task) => task.is_completed && !task.approved);

  async function handleApproveAll(list) {
    setError("");
    setMessage("");
    let approvedCount = 0;
    for (const task of list) {
      setBusyTaskId(task.id);
      try {
        await onApproveTask(task.id);
        approvedCount += 1;
      } catch (approveError) {
        setError(getErrorMessage(approveError, ADMIN_MESSAGES.approveTaskError));
        break;
      }
    }
    setBusyTaskId(null);
    if (approvedCount > 0) {
      setMessage(`Schváleno úkolů: ${approvedCount}.`);
    }
  }
  async function handleApprove(taskId) {
    setBusyTaskId(taskId);
    setError("");
    setMessage("");

    try {
      const response = await onApproveTask(taskId);
      setMessage(response.detail || ADMIN_MESSAGES.approveTaskSuccess);
    } catch (approveError) {
      setError(getErrorMessage(approveError, ADMIN_MESSAGES.approveTaskError));
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleResetDaily() {
    setError("");
    setMessage("");

    try {
      const response = await api("/game/reset-daily", { method: "POST" });
      setMessage(response.detail || ADMIN_MESSAGES.resetDailySuccess);
      await onDataChanged();
    } catch (resetError) {
      setError(getErrorMessage(resetError, ADMIN_MESSAGES.resetDailyError));
    }
  }

  async function handleSetMemberPin(memberId) {
    const member = users.find((item) => item.id === memberId);
    const memberName = member?.username || "tohoto člena";
    const pin = window.prompt(`Zadej nový PIN (4–6 číslic) pro "${memberName}". Použije se pro přihlášení v prohlížeči/PWA bez Telegramu.`);
    if (pin === null) {
      return;
    }
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError("PIN musí mít 4 až 6 číslic.");
      return;
    }
    setBusyMemberId(memberId);
    setError("");
    setMessage("");
    try {
      await api("/auth/pin/set", {
        method: "POST",
        body: { member_user_id: memberId, pin: pin.trim() },
      });
      setMessage(`PIN pro "${memberName}" byl nastaven.`);
    } catch (pinError) {
      setError(getErrorMessage(pinError, "PIN se nepodařilo nastavit."));
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleToggleMemberRole(memberId) {
    const member = users.find((item) => item.id === memberId);
    if (!member) {
      return;
    }
    const memberName = member.username || "tohoto člena";
    const nextRole = member.role === "parent" ? "child" : "parent";
    const question =
      nextRole === "parent"
        ? `Udělat z "${memberName}" rodiče? Získá plný přístup k administraci rodiny.`
        : `Změnit "${memberName}" zpět na dítě? Přijde o přístup k administraci.`;
    if (!window.confirm(question)) {
      return;
    }
    setBusyMemberId(memberId);
    setError("");
    setMessage("");
    try {
      await api(`/users/${memberId}`, { method: "PUT", body: { role: nextRole } });
      setMessage(nextRole === "parent" ? `"${memberName}" je teď rodič.` : `"${memberName}" je teď dítě.`);
      await loadUsers();
      await onDataChanged();
    } catch (roleError) {
      setError(getErrorMessage(roleError, "Roli se nepodařilo změnit."));
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleDeleteMember(memberId) {
    const member = users.find((item) => item.id === memberId);
    const memberName = member?.username || "tohoto člena";
    if (!window.confirm(`Opravdu odebrat "${memberName}" z rodiny? Smažou se tím všechna jeho data (XP, zlato, historie úkolů) a jde to vrátit jen znovupřipojením.`)) {
      return;
    }
    setBusyMemberId(memberId);
    setError("");
    setMessage("");

    try {
      await api(`/users/${memberId}`, { method: "DELETE" });
      setMessage(ADMIN_MESSAGES.deleteMemberSuccess);
      await loadUsers();
      await onDataChanged();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, ADMIN_MESSAGES.deleteMemberError));
    } finally {
      setBusyMemberId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 px-4 pb-28 pt-4 text-slate-100">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        {adminTab === "overview" && (
        <section className="rounded-3xl border border-cyan-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950 p-6 shadow-2xl">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="text-sm uppercase tracking-[0.35em] text-cyan-300">
                Administrace rodiny
              </div>
              <h1 className="mt-2 text-3xl font-black text-white">Správa úkolů a odměn</h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-300">
                Vytvářej mise pro děti, spravuj odměny a schvaluj mimořádné úkoly.
              </p>
              {family ? (
                <div className="mt-4 inline-flex rounded-2xl border border-cyan-400/30 bg-cyan-400/10 px-4 py-2 text-sm font-semibold text-cyan-100">
                  Rodina {family.name} | kód {family.invite_code}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={handleResetDaily}
              className="rounded-2xl border border-cyan-400/50 bg-cyan-400/10 px-4 py-3 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20"
            >
              Reset denních úkolů
            </button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Děti</div>
              <div className="mt-2 text-3xl font-bold text-white">{players.length}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Aktivní úkoly</div>
              <div className="mt-2 text-3xl font-bold text-white">{tasks.length}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Ke schválení</div>
              <div className="mt-2 text-3xl font-bold text-white">
                {tasks.filter((task) => !task.is_daily && !task.approved).length}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Odměny</div>
              <div className="mt-2 text-3xl font-bold text-white">{rewards.length}</div>
            </div>
          </div>
        </section>
        )}


        {error ? (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
            {error}
          </div>
        ) : null}
        {message ? (
          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
            {message}
          </div>
        ) : null}

        {adminTab === "overview" ? (
          <>
            <FamilyGoalCard isParent />
            <WeeklyOverview />
          </>
        ) : null}

        {adminTab === "overview" && engagementSummary ? (
          <section className="rounded-3xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/60 to-slate-900 p-5 shadow-xl">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-widest text-cyan-300">Přehled aktivity</div>
                <h2 className="mt-1 text-xl font-bold text-white">Posledních {engagementSummary.period_days} dní</h2>
                <p className="mt-1 text-xs text-cyan-100/80">
                  Období {engagementSummary.period_start} až {engagementSummary.period_end}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-400/40 bg-emerald-400/10 px-3 py-2 text-sm font-semibold text-emerald-200">
                Dokonceni: {engagementSummary.completion_rate_7d}%
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Děti aktivní</div>
                <div className="mt-1 text-2xl font-bold text-white">
                  {engagementSummary.active_children_7d}/{engagementSummary.children_total}
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Přidělené úkoly</div>
                <div className="mt-1 text-2xl font-bold text-white">{engagementSummary.assigned_tasks_7d}</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Dokončené úkoly</div>
                <div className="mt-1 text-2xl font-bold text-cyan-300">{engagementSummary.completed_tasks_7d}</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Nákupy odměn</div>
                <div className="mt-1 text-2xl font-bold text-amber-300">{engagementSummary.purchases_7d}</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <div className="text-xs uppercase tracking-[0.2em] text-slate-400">Průměr dokončenosti</div>
                <div className="mt-1 text-2xl font-bold text-emerald-300">{engagementSummary.completion_rate_7d}%</div>
              </div>
            </div>

            {engagementSummary.children?.length ? (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs uppercase tracking-[0.2em] text-slate-400">
                      <th className="py-2 pr-3">Dítě</th>
                      <th className="py-2 pr-3">Přidělené</th>
                      <th className="py-2 pr-3">Dokončené</th>
                      <th className="py-2 pr-3">Dokončení</th>
                      <th className="py-2 pr-3">Čeká na schválení</th>
                      <th className="py-2 pr-0">Streak</th>
                    </tr>
                  </thead>
                  <tbody>
                    {engagementSummary.children.map((child) => (
                      <tr key={child.user_id} className="border-b border-white/5 text-slate-200 last:border-b-0">
                        <td className="py-2 pr-3 font-semibold text-white">{child.username}</td>
                        <td className="py-2 pr-3">{child.assigned_tasks_7d}</td>
                        <td className="py-2 pr-3">{child.completed_tasks_7d}</td>
                        <td className="py-2 pr-3">{child.completion_rate_7d}%</td>
                        <td className="py-2 pr-3">{child.pending_approval}</td>
                        <td className="py-2 pr-0">{child.streak}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
          <div className="space-y-6">
            {adminTab === "family" && (
            <section id="family-planner" className="scroll-mt-6 rounded-3xl border border-fuchsia-500/30 bg-slate-900 p-5 shadow-xl">
              <div className="mb-4">
                <h2 className="text-xl font-bold text-white">AI denní plán pro celou rodinu</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Vygeneruje úkoly napříč dětmi podle historie plnění a dovolí je naplánovat na konkrétní den, nebo stejně rozložit na celý týden.
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-200">Společný cíl</span>
                    <input
                      name="goal"
                      value={familyPlannerForm.goal}
                      onChange={handleFamilyPlannerChange}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-fuchsia-400"
                      placeholder="Třeba samostatnost"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-200">Úkolů na dítě</span>
                    <input
                      name="tasks_per_child"
                      type="number"
                      min="1"
                      max="5"
                      value={familyPlannerForm.tasks_per_child}
                      onChange={handleFamilyPlannerChange}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-fuchsia-400"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-200">Den plánu</span>
                    <input
                      name="start_date"
                      type="date"
                      value={familyPlannerForm.start_date}
                      onChange={handleFamilyPlannerChange}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-fuchsia-400"
                    />
                  </label>
                  <label className="flex items-center gap-3 rounded-2xl border border-fuchsia-400/20 bg-fuchsia-400/5 px-4 py-3 lg:col-span-2">
                    <input
                      name="repeat_same_tasks_all_week"
                      type="checkbox"
                      checked={familyPlannerForm.repeat_same_tasks_all_week}
                      onChange={handleFamilyPlannerChange}
                      className="h-4 w-4"
                    />
                    <span className="text-sm font-medium text-fuchsia-100">
                      Stejné úkoly každý den celý týden
                    </span>
                  </label>
                </div>

                <fieldset className="rounded-2xl border border-fuchsia-400/20 bg-fuchsia-400/5 px-4 py-3">
                  <legend className="px-1 text-sm font-medium text-fuchsia-100">Typy úkolů</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ["domacnost", "Domácnost (nádobí, úklid, prádlo)"],
                      ["samostatnost", "Samostatnost (ráno, pořádek)"],
                      ["pohyb", "Pohyb a sport"],
                      ["skola", "Školní úkoly"],
                    ].map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 text-sm text-slate-200">
                        <input
                          type="checkbox"
                          name="categories"
                          value={key}
                          checked={(familyPlannerForm.categories || []).includes(key)}
                          onChange={() => toggleFamilyPlannerCategory(key)}
                          className="h-4 w-4"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={handleGenerateFamilyPlanner}
                    disabled={generatingFamilyPlanner || players.length === 0}
                    className="rounded-2xl border border-fuchsia-400/40 bg-fuchsia-400/10 px-4 py-3 text-sm font-bold text-fuchsia-100 transition hover:bg-fuchsia-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {generatingFamilyPlanner ? "Generuji rodinný plán..." : "Vygenerovat rodinný plán"}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyFamilyPlanner}
                    disabled={applyingFamilyPlanner || selectedFamilyPlannerTasks.size === 0}
                    className="rounded-2xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm font-bold text-emerald-100 transition hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {applyingFamilyPlanner
                      ? "Používám plán..."
                      : `Aplikovat plán (${selectedFamilyPlannerTasks.size})`}
                  </button>
                </div>

                {players.length === 0 ? (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                    Nejdřív je potřeba mít v rodině alespoň jedno dítě. Potom lze AI rodinný plán vygenerovat.
                  </div>
                ) : null}

                {familyPlannerChildren.length > 0 ? (
                  <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-400/10 p-4">
                    <div className="mb-3 flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="selectAllFamilyPlanner"
                        checked={
                          selectedFamilyPlannerTasks.size > 0 &&
                          familyPlannerChildren.every((child) =>
                            (child.tasks || []).every((_, idx) =>
                              selectedFamilyPlannerTasks.has(`${child.user_id}:${idx}`)
                            )
                          )
                        }
                        onChange={(e) => handleToggleAllFamilyPlannerTasks(e.target.checked)}
                        className="h-4 w-4 cursor-pointer"
                      />
                      <label htmlFor="selectAllFamilyPlanner" className="text-xs font-bold uppercase tracking-[0.2em] text-fuchsia-200 cursor-pointer">
                        Vybrat všechny navržené úkoly
                      </label>
                    </div>

                    <div className="space-y-3">
                      {familyPlannerChildren.map((child) => (
                        <div key={child.user_id} className="rounded-xl border border-fuchsia-300/20 bg-slate-950/40 p-3">
                          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold text-fuchsia-100">
                            <span>
                              {child.child_name} • 14d splněno {child.history?.completed_last_14_days ?? 0}
                            </span>
                            {child.age_known ? null : (
                              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs text-amber-200">
                                věk není zadán
                              </span>
                            )}
                          </div>
                          <ChildAgeField
                            api={api}
                            childId={child.user_id}
                            childName={child.child_name}
                            initialAge={child.age}
                            onSaved={(age) =>
                              setFamilyPlannerChildren((current) =>
                                current.map((item) =>
                                  item.user_id === child.user_id ? { ...item, age, age_known: true } : item
                                )
                              )
                            }
                          />
                          <div className="space-y-2">
                            {(child.tasks || []).map((taskItem, idx) => {
                              const key = `${child.user_id}:${idx}`;
                              return (
                                <div key={key} className="rounded-lg border border-fuchsia-300/20 bg-slate-950/50 px-3 py-2">
                                  <label className="flex cursor-pointer items-start gap-3">
                                    <input
                                      type="checkbox"
                                      checked={selectedFamilyPlannerTasks.has(key)}
                                      onChange={() => handleToggleFamilyPlannerTask(key)}
                                      className="mt-1 h-4 w-4"
                                    />
                                    <span className="text-sm text-fuchsia-50">
                                      <span className="font-semibold">{taskItem.title}</span>
                                      <span className="ml-2 text-xs text-fuchsia-200/80">
                                        {taskItem.xp} XP • {taskItem.gold} gold • {taskItem.requires_proof ? "důkaz" : "bez důkazu"}
                                      </span>
                                    </span>
                                  </label>
                                  <div className="mt-3 flex items-center justify-between gap-3 pl-7">
                                    <span className="text-xs font-semibold uppercase tracking-[0.2em] text-fuchsia-200/70">
                                      Den úkolu
                                    </span>
                                    <select
                                      value={familyPlannerSchedule[key] || familyPlannerForm.start_date}
                                      disabled={familyPlannerForm.repeat_same_tasks_all_week}
                                      onChange={(event) => handleFamilyPlannerScheduleChange(key, event.target.value)}
                                      className="rounded-xl border border-fuchsia-300/20 bg-slate-900 px-3 py-2 text-xs text-white outline-none transition focus:border-fuchsia-400 disabled:opacity-50"
                                    >
                                      {planningWeek.map((entry) => (
                                        <option key={entry.key} value={entry.key}>
                                          {entry.label} {entry.day}.
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  {familyPlannerForm.repeat_same_tasks_all_week ? (
                                    <div className="mt-2 pl-7 text-xs text-fuchsia-200/70">
                                      Ulozi se pro kazdy den v nasledujicich 7 dnech.
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
              )}

            {adminTab === "tasks" && (
            <section id="task-create" className="scroll-mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">{editingTaskId ? "Upravit úkol" : "Nový úkol"}</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {editingTaskId
                      ? "Kliknutý úkol můžeš upravit a znovu uložit."
                      : "Přiřaď konkrétní úkol vybranému dítěti."}
                  </p>
                </div>
                {!editingTaskId ? (
                  <button
                    type="button"
                    onClick={() => setTaskFormOpen((open) => !open)}
                    aria-expanded={taskFormOpen}
                    className="shrink-0 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-bold text-cyan-100 transition hover:bg-cyan-500/20"
                  >
                    {taskFormOpen ? "Zavřít" : "+ Přidat úkol"}
                  </button>
                ) : null}
              </div>
              {taskFormOpen || editingTaskId ? (
              <>
              <button
                type="button"
                aria-label="Zavřít formulář úkolu"
                onClick={editingTaskId ? handleCancelTaskEdit : handleCloseNewTask}
                className="fixed inset-0 z-[45] bg-slate-950/70 md:hidden"
              />
              <form className="space-y-4 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:max-h-[85vh] max-md:overflow-y-auto max-md:rounded-t-3xl max-md:border-t max-md:border-cyan-400/40 max-md:bg-slate-900 max-md:p-5 max-md:shadow-2xl" onSubmit={handleCreateTask}>
                <div className="sticky top-0 z-10 -mx-5 -mt-5 mb-1 flex items-center justify-between border-b border-slate-700 bg-slate-900 px-5 py-3 md:hidden">
                  <span className="text-base font-bold text-white">{editingTaskId ? "Úprava úkolu" : "Přidání úkolu"}</span>
                </div>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Název</span>
                  <input
                    required
                    name="title"
                    value={taskForm.title}
                    onChange={handleTaskChange}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    placeholder="Třeba Úklid pokoje"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Popis</span>
                  <textarea
                    name="description"
                    value={taskForm.description}
                    onChange={handleTaskChange}
                    rows="4"
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    placeholder="Co přesně je potřeba splnit"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleRewriteTask}
                  disabled={rewritingTask}
                  className="w-full rounded-2xl border border-violet-400/40 bg-violet-400/10 px-4 py-3 text-sm font-bold text-violet-100 transition hover:bg-violet-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {rewritingTask ? "Generuji návrh..." : "Navrhnout herní úkol pomocí AI"}
                </button>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    {ADMIN_MESSAGES.aiStyleLabel}
                  </span>
                  <select
                    value={rewriteStyle}
                    onChange={(event) => setRewriteStyle(event.target.value)}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-violet-400"
                  >
                    {AI_REWRITE_STYLES.map((style) => (
                      <option key={style.id} value={style.id}>
                        {style.label}
                      </option>
                    ))}
                  </select>
                </label>
                {taskSuggestion ? (
                  <div className="rounded-2xl border border-violet-400/30 bg-violet-400/10 p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.2em] text-violet-200">
                      AI návrh
                    </div>
                    <div className="mt-3 space-y-2 text-sm text-violet-50">
                      <div>
                        <span className="font-semibold text-violet-200">Název:</span>{" "}
                        {taskSuggestion.title || "Bez návrhu"}
                      </div>
                      <div>
                        <span className="font-semibold text-violet-200">XP:</span>{" "}
                        {taskSuggestion.xp ?? "Bez návrhu"}
                      </div>
                      <div>
                        <span className="font-semibold text-violet-200">Styl:</span>{" "}
                        {taskSuggestion.style}
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => applyTaskSuggestion("title")}
                        className="rounded-2xl border border-violet-300/40 bg-slate-950/40 px-3 py-2 text-sm font-semibold text-violet-100 transition hover:bg-slate-950/60"
                      >
                        Převzít název
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTaskSuggestion("xp")}
                        className="rounded-2xl border border-violet-300/40 bg-slate-950/40 px-3 py-2 text-sm font-semibold text-violet-100 transition hover:bg-slate-950/60"
                      >
                        Převzít XP
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTaskSuggestion("all")}
                        className="rounded-2xl bg-violet-300 px-3 py-2 text-sm font-bold text-violet-950 transition hover:bg-violet-200"
                      >
                        Převzít vše
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleRewriteTask}
                      disabled={rewritingTask}
                      className="mt-3 w-full rounded-2xl border border-violet-300/40 bg-slate-950/40 px-3 py-2 text-sm font-semibold text-violet-100 transition hover:bg-slate-950/60 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {rewritingTask ? "Generuji návrh..." : ADMIN_MESSAGES.aiRetry}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTaskSuggestion(null)}
                      className="mt-2 w-full rounded-2xl px-3 py-2 text-sm font-semibold text-violet-200 underline-offset-2 hover:underline"
                    >
                      Zahodit návrh
                    </button>
                  </div>
                ) : null}
                {editingTaskId ? (
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-200">Komu přiřadit</span>
                    <select
                      required
                      name="user_id"
                      value={taskForm.user_id}
                      onChange={handleTaskChange}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    >
                      {players.length === 0 ? <option value="">Nejsou dostupné žádné děti</option> : null}
                      {players.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.username || member.telegram_id}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                <fieldset className="block">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <legend className="text-sm font-medium text-slate-200">Komu přiřadit</legend>
                    {players.length > 1 ? (
                      <button
                        type="button"
                        onClick={toggleAllTaskAssignees}
                        className="text-xs font-semibold text-cyan-300 underline-offset-2 hover:underline"
                      >
                        {players.every((member) => taskAssigneeIds.includes(String(member.id)))
                          ? "Odznačit všechny"
                          : "Všem dětem"}
                      </button>
                    ) : null}
                  </div>
                  {players.length === 0 ? (
                    <p className="text-sm text-slate-400">Nejsou dostupné žádné děti</p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {players.map((member) => {
                        const memberId = String(member.id);
                        const checked = taskAssigneeIds.includes(memberId);
                        return (
                          <label
                            key={member.id}
                            className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 transition ${
                              checked
                                ? "border-cyan-400 bg-cyan-500/10 text-white"
                                : "border-slate-700 bg-slate-950 text-slate-300"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTaskAssignee(memberId)}
                              className="h-4 w-4 accent-cyan-400"
                            />
                            <span className="font-semibold">{member.username || member.telegram_id}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </fieldset>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-200">XP</span>
                    <input
                      min="0"
                      type="number"
                      name="xp"
                      value={taskForm.xp}
                      onChange={handleTaskChange}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-200">Zlato</span>
                    <input
                      min="0"
                      type="number"
                      name="gold"
                      value={taskForm.gold}
                      onChange={handleTaskChange}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3">
                  <input
                    type="checkbox"
                    name="is_daily"
                    checked={taskForm.is_daily}
                    onChange={handleTaskChange}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-cyan-400"
                  />
                  <span className="text-sm text-slate-200">Opakovat denně</span>
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Den v kalendari</span>
                  <input
                    type="date"
                    name="due_date"
                    value={taskForm.due_date}
                    onChange={handleTaskChange}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                  />
                  <span className="mt-2 block text-xs text-slate-400">
                    Vyber den, kdy se má jednorázový úkol zobrazit dítěti.
                  </span>
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Čas připomínky</span>
                  <input
                    type="time"
                    name="due_time"
                    value={taskForm.due_time}
                    onChange={handleTaskChange}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                  />
                  <span className="mt-2 block text-xs text-slate-400">
                    Pokud je vyplněný, dítě dostane připomínku v nastavený čas.
                  </span>
                </label>
                <label className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3">
                  <input
                    type="checkbox"
                    name="requires_proof"
                    checked={taskForm.requires_proof}
                    onChange={handleTaskChange}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-fuchsia-400"
                  />
                  <span className="text-sm text-slate-200">Vyžadovat důkaz splnění (AI kontrola)</span>
                </label>
                <select
                  name="recurrence"
                  value={taskForm.recurrence || ""}
                  onChange={handleTaskChange}
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="">Bez opakování</option>
                  <option value="daily">Denně</option>
                  <option value="weekly">Každý pondělí</option>
                  <option value="custom">Vlastní dny</option>
                </select>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="submit"
                    disabled={submittingTask || players.length === 0}
                    className="w-full rounded-2xl bg-cyan-400 px-4 py-3 font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                  >
                    {submittingTask ? "Ukládám..." : editingTaskId ? "Uložit změny" : taskAssigneeIds.length > 1 ? `Vytvořit úkol pro ${taskAssigneeIds.length} dětí` : "Vytvořit úkol"}
                  </button>
                  {editingTaskId ? (
                    <button
                      type="button"
                      onClick={handleCancelTaskEdit}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-white"
                    >
                      Zrušit úpravu
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCloseNewTask}
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-white"
                    >
                      Zrušit
                    </button>
                  )}
                </div>
              </form>
              </>
              ) : null}
            </section>
              )}

            {adminTab === "rewards" && <WishInbox onChanged={onDataChanged} />}

            {adminTab === "rewards" && (
            <section id="reward-create" className="scroll-mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
              <div className="mb-4">
                <h2 className="text-xl font-bold text-white">{editingRewardId ? "Upravit odměnu" : "Nová odměna"}</h2>
                <p className="mt-1 text-sm text-slate-400">Přidej novou položku do rodinného obchodu.</p>
              </div>
              <form className="space-y-4" onSubmit={handleCreateReward}>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Název</span>
                  <input
                    required
                    name="name"
                    value={rewardForm.name}
                    onChange={handleRewardChange}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    placeholder="Třeba filmový večer"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Popis</span>
                  <textarea
                    name="description"
                    value={rewardForm.description}
                    onChange={handleRewardChange}
                    rows="3"
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                    placeholder="Co přesně dítě dostane"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleRewriteReward}
                  disabled={rewritingReward}
                  className="w-full rounded-2xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm font-bold text-emerald-100 transition hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {rewritingReward ? "Generuji návrh..." : "Navrhnout odměnu pomocí AI"}
                </button>
                {rewardSuggestion ? (
                  <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4">
                    <div className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-200">
                      AI návrh odměny
                    </div>
                    <div className="mt-3 space-y-2 text-sm text-emerald-50">
                      <div>
                        <span className="font-semibold text-emerald-200">Název:</span>{" "}
                        {rewardSuggestion.name || "Bez návrhu"}
                      </div>
                      <div>
                        <span className="font-semibold text-emerald-200">Cena:</span>{" "}
                        {rewardSuggestion.cost ?? "Bez návrhu"}
                      </div>
                      <div>
                        <span className="font-semibold text-emerald-200">Styl:</span>{" "}
                        {rewardSuggestion.style}
                      </div>
                    </div>
                    <div className="mt-4 grid gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        onClick={() => applyRewardSuggestion("name")}
                        className="rounded-2xl border border-emerald-300/40 bg-slate-950/40 px-3 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-slate-950/60"
                      >
                        Převzít název
                      </button>
                      <button
                        type="button"
                        onClick={() => applyRewardSuggestion("cost")}
                        className="rounded-2xl border border-emerald-300/40 bg-slate-950/40 px-3 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-slate-950/60"
                      >
                        Převzít cenu
                      </button>
                      <button
                        type="button"
                        onClick={() => applyRewardSuggestion("all")}
                        className="rounded-2xl bg-emerald-300 px-3 py-2 text-sm font-bold text-emerald-950 transition hover:bg-emerald-200"
                      >
                        Převzít vše
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleRewriteReward}
                      disabled={rewritingReward}
                      className="mt-3 w-full rounded-2xl border border-emerald-300/40 bg-slate-950/40 px-3 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-slate-950/60 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {rewritingReward ? "Generuji návrh..." : ADMIN_MESSAGES.aiRetry}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRewardSuggestion(null)}
                      className="mt-2 w-full rounded-2xl px-3 py-2 text-sm font-semibold text-emerald-200 underline-offset-2 hover:underline"
                    >
                      Zahodit návrh
                    </button>
                  </div>
                ) : null}
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">Cena ve zlatě</span>
                  <input
                    min="0"
                    type="number"
                    name="cost"
                    value={rewardForm.cost}
                    onChange={handleRewardChange}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submittingReward}
                  className="w-full rounded-2xl bg-emerald-400 px-4 py-3 font-bold text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                >
                  {submittingReward ? "Ukládám..." : editingRewardId ? "Uložit změny" : "Vytvořit odměnu"}
                </button>
                {editingRewardId ? (
                  <button
                    type="button"
                    onClick={handleCancelRewardEdit}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-white"
                  >
                    Zrušit úpravu
                  </button>
                ) : null}
              </form>
            </section>
              )}
          </div>

          <div className="space-y-6">
            {adminTab === "tasks" && (
            <section id="task-list" className="scroll-mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
              <div className="mb-4 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Aktivní úkoly</h2>
                  <p className="mt-1 text-sm text-slate-400">Přehled všech úkolů v rodině.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile("family-quest-ukoly.ics", buildIcs(tasks), "text/calendar;charset=utf-8")
                    }
                    className="rounded-2xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-white"
                  >
                    Do kalendáře (.ics)
                  </button>
                  <button
                    type="button"
                    onClick={onDataChanged}
                    className="rounded-2xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-white"
                  >
                    Obnovit
                  </button>
                </div>
              </div>
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                    Stav úkolu
                  </span>
                  <select
                    value={taskStatusFilter}
                    onChange={(event) => setTaskStatusFilter(event.target.value)}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white outline-none transition focus:border-cyan-400"
                  >
                    <option value="all">Všechny</option>
                    <option value="pending">Aktivní</option>
                    <option value="completed">Dokončené</option>
                    <option value="approval">Čekající na schválení</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                    Dítě
                  </span>
                  <select
                    value={taskChildFilter}
                    onChange={(event) => setTaskChildFilter(event.target.value)}
                    className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white outline-none transition focus:border-cyan-400"
                  >
                    <option value="all">Všechny děti</option>
                    {players.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.username || member.telegram_id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {pendingApprovalTasks.length > 1 ? (
                <button
                  type="button"
                  onClick={() => handleApproveAll(pendingApprovalTasks)}
                  className="mb-3 w-full rounded-2xl bg-emerald-400 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-emerald-300"
                >
                  Schválit vše čekající ({pendingApprovalTasks.length})
                </button>
              ) : null}
              <div className="mb-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                  Týdenní kalendář úkolů
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  <button
                    type="button"
                    onClick={() => setTaskDateFilter("all")}
                    className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
                      taskDateFilter === "all"
                        ? "bg-cyan-400 text-slate-950"
                        : "border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400"
                    }`}
                  >
                    Vše
                  </button>
                  {weekCalendar.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => setTaskDateFilter(entry.key)}
                      className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
                        taskDateFilter === entry.key
                          ? "bg-cyan-400 text-slate-950"
                          : "border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400"
                      }`}
                    >
                      <div>{entry.label}</div>
                      <div className="text-[11px] opacity-80">{entry.day}</div>
                    </button>
                  ))}
                </div>
              </div>
              {loading ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-8 text-center text-slate-400">
                  Načítám administraci...
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950 px-4 py-8 text-center text-slate-400">
                  Žádný úkol neodpovídá zvolenému filtru.
                </div>
              ) : (
                <div className="grid gap-4">
                  {filteredTasks.map((task) => {
                    const assignee = users.find((member) => member.id === task.user_id);
                    const needsApproval = Boolean(task.is_completed && !task.approved);
                    const needsProofReview = Boolean(task.requires_proof && task.ai_flagged && !task.approved);
                    return (
                      <article
                        key={task.id}
                        className="rounded-3xl border border-slate-800 bg-slate-950 p-4 transition hover:border-cyan-500/50"
                      >
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <button
                            type="button"
                            onClick={() => handleStartTaskEdit(task)}
                            className="flex-1 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-lg font-bold text-white">{task.title}</h3>
                              {task.is_daily ? (
                                <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-xs font-semibold text-amber-200">
                                  Denně
                                </span>
                              ) : null}
                              {task.is_completed ? (
                                <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-xs font-semibold text-emerald-200">
                                  Dítětem splněno
                                </span>
                              ) : null}
                              {task.approved ? (
                                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-1 text-xs font-semibold text-cyan-200">
                                  Rodičem schváleno
                                </span>
                              ) : null}
                              {needsApproval ? (
                                <span className="rounded-full border border-rose-400/30 bg-rose-400/10 px-2 py-1 text-xs font-semibold text-rose-200">
                                  Čeká na schválení
                                </span>
                              ) : null}
                              {task.requires_proof ? (
                                <span className="rounded-full border border-fuchsia-400/30 bg-fuchsia-400/10 px-2 py-1 text-xs font-semibold text-fuchsia-200">
                                  Důkaz povinný
                                </span>
                              ) : null}
                              {task.proof_submitted_at ? (
                                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-1 text-xs font-semibold text-cyan-200">
                                  Důkaz odeslán
                                </span>
                              ) : null}
                              {needsProofReview ? (
                                <span className="rounded-full border border-orange-400/30 bg-orange-400/10 px-2 py-1 text-xs font-semibold text-orange-200">
                                  AI příznak: kontrola rodičem
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-2 text-sm text-slate-400">
                              {task.description || "Bez doplněného popisu."}
                            </p>
                            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                              <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-cyan-200">
                                {task.xp} XP
                              </span>
                              <span className="rounded-full bg-yellow-300/10 px-3 py-1 text-yellow-100">
                                {task.gold} zlata
                              </span>
                              <span className="rounded-full bg-white/5 px-3 py-1 text-slate-300">
                                {assignee?.username || assignee?.telegram_id || "Bez přiřazení"}
                              </span>
                              {task.due_time ? (
                                <span className="rounded-full bg-sky-400/10 px-3 py-1 text-sky-200">
                                  Cas {task.due_time}
                                </span>
                              ) : null}
                              {task.due_date ? (
                                <span className="rounded-full bg-indigo-400/10 px-3 py-1 text-indigo-200">
                                  Den {task.due_date}
                                </span>
                              ) : null}
                              {task.ai_review_score != null ? (
                                <span className="rounded-full bg-fuchsia-400/10 px-3 py-1 text-fuchsia-200">
                                  AI score {task.ai_review_score}
                                </span>
                              ) : null}
                            </div>
                            {task.ai_review_note ? (
                              <p className="mt-2 text-xs text-fuchsia-200/80">{task.ai_review_note}</p>
                            ) : null}
                            {task.proof_text ? (
                              <div className="mt-3 rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2 text-xs text-fuchsia-100">
                                <span className="font-semibold">Důkaz (text): </span>
                                {task.proof_text}
                              </div>
                            ) : null}
                            {task.proof_media_url ? (
                              <div className="mt-3 rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-3">
                                <div className="text-xs font-semibold text-cyan-100">Důkaz (foto/video)</div>
                                {String(task.proof_media_url).startsWith("data:image") ? (
                                  <img
                                    src={task.proof_media_url}
                                    alt={`Důkaz k úkolu ${task.title}`}
                                    className="mt-2 max-h-72 w-full rounded-xl object-contain"
                                  />
                                ) : (
                                  <a
                                    href={task.proof_media_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="mt-2 inline-block text-xs font-semibold text-cyan-200 underline"
                                    onClick={(event) => event.stopPropagation()}
                                  >
                                    Otevřít přiložený důkaz
                                  </a>
                                )}
                              </div>
                            ) : null}
                            <div className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
                              Klikni pro úpravu úkolu
                            </div>
                          </button>
                          <div className="flex flex-wrap gap-2">
                            {needsApproval ? (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleApprove(task.id);
                                }}
                                disabled={busyTaskId === task.id}
                                className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {busyTaskId === task.id ? "Schvaluji..." : "Schválit"}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDeleteTask(task.id);
                              }}
                              disabled={busyTaskId === task.id}
                              className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {busyTaskId === task.id ? "Pracuji..." : "Smazat"}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
              )}

            {adminTab === "tasks" && <RecurringTasksPanel api={api} players={players} onChanged={onDataChanged} />}

            {adminTab === "rewards" && (
            <section id="reward-list" className="scroll-mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
              <div className="mb-4">
                <h2 className="text-xl font-bold text-white">Odměny v obchodě</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Položky, které si děti mohou koupit za zlato.
                </p>
              </div>
              {rewards.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950 px-4 py-8 text-center text-slate-400">
                  Zatím tu nejsou žádné odměny.
                </div>
              ) : (
                <div className="grid gap-4">
                  {rewards.map((reward) => (
                    <article
                      key={reward.id}
                      className="rounded-3xl border border-slate-800 bg-slate-950 p-4 transition hover:border-emerald-500/50"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-lg font-bold text-white">{reward.name}</h3>
                          <p className="mt-2 text-sm text-slate-400">
                            {reward.description || "Bez doplněného popisu."}
                          </p>
                          <div className="mt-3 inline-flex rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                            {reward.cost} zlata
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartRewardEdit(reward)}
                          aria-label={`Upravit odměnu ${reward.name}`}
                          className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/20"
                        >
                          Upravit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReward(reward.id)}
                          disabled={busyRewardId === reward.id}
                          className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {busyRewardId === reward.id ? "Pracuji..." : "Smazat"}
                        </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
              )}

            {adminTab === "family" && (
            <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
              <div className="mb-4">
                <h2 className="text-xl font-bold text-white">Členové rodiny</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Spravuj členství v rodině. Odebrání člena smaže všechna jeho data.
                </p>
              </div>
              {users.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950 px-4 py-8 text-center text-slate-400">
                  Zatím tu nejsou žádní členové.
                </div>
              ) : (
                <div className="grid gap-3">
                  {users.map((member) => (
                    <article
                      key={member.id}
                      className="flex flex-col gap-3 rounded-3xl border border-slate-800 bg-slate-950 px-4 py-3 md:flex-row md:items-center md:justify-between md:gap-4"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-slate-800 text-xl">
                          {member.avatar || "👤"}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-bold text-white">
                              {member.username || member.telegram_id}
                            </span>
                            <span className="rounded-full bg-slate-700 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
                              {member.role}
                            </span>
                          </div>
                          <div className="mt-1 flex gap-3 text-xs text-slate-400">
                            <span>{member.xp} XP</span>
                            <span>{member.gold} zlata</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 md:flex-shrink-0 md:justify-end">
                        <button
                          type="button"
                          onClick={() => handleSetMemberPin(member.id)}
                          disabled={busyMemberId === member.id}
                          className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {busyMemberId === member.id ? "..." : "Nastavit PIN"}
                        </button>
                        {member.id !== user?.id ? (
                          <button
                            type="button"
                            onClick={() => handleToggleMemberRole(member.id)}
                            disabled={busyMemberId === member.id}
                            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-100 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {member.role === "parent" ? "Změnit na dítě" : "Udělat rodičem"}
                          </button>
                        ) : null}
                        {member.id !== user?.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteMember(member.id)}
                            disabled={busyMemberId === member.id}
                            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {busyMemberId === member.id ? "Odebírám..." : "Odebrat"}
                          </button>
                        ) : (
                          <span className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300">
                            Ty
                          </span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
              )}

            {/* Rodinne vyzvy */}
            {adminTab === "family" && (
            <section className="rounded-3xl border border-amber-500/30 bg-slate-900 p-5 shadow-xl">
              <h2 className="mb-4 text-lg font-black text-amber-200">🏆 Rodinné výzvy a sezónní eventy</h2>

              <form onSubmit={handleCreateChallenge} className="mb-4 grid gap-2 sm:grid-cols-2">
                <input
                  name="title"
                  required
                  value={challengeForm.title}
                  onChange={handleChallengeChange}
                  placeholder="Název výzvy"
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <input
                  name="description"
                  value={challengeForm.description}
                  onChange={handleChallengeChange}
                  placeholder="Popis"
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <label className="grid gap-1 text-xs font-semibold text-slate-400">
                  <span>Cíl (počet)</span>
                  <input
                  name="target"
                  type="number"
                  min="1"
                  value={challengeForm.target}
                  onChange={handleChallengeChange}
                  placeholder="Cíl"
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-slate-400">
                  <span>Počet dní</span>
                  <input
                  name="days"
                  type="number"
                  min="1"
                  value={challengeForm.days}
                  onChange={handleChallengeChange}
                  placeholder="Dní"
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-slate-400">
                  <span>Bonus XP</span>
                  <input
                  name="bonus_xp"
                  type="number"
                  min="0"
                  value={challengeForm.bonus_xp}
                  onChange={handleChallengeChange}
                  placeholder="Bonus XP"
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-slate-400">
                  <span>Bonus zlato</span>
                  <input
                  name="bonus_gold"
                  type="number"
                  min="0"
                  value={challengeForm.bonus_gold}
                  onChange={handleChallengeChange}
                  placeholder="Bonus gold"
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                </label>
                <button
                  type="submit"
                  disabled={creatingChallenge}
                  className="rounded-2xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm font-bold text-amber-100 transition hover:bg-amber-400/20 disabled:opacity-60 sm:col-span-2"
                >
                  {creatingChallenge ? "Vytvářím výzvu..." : "Vytvořit týmovou výzvu"}
                </button>
              </form>

              <div className="mb-4 rounded-2xl border border-fuchsia-400/30 bg-fuchsia-400/5 p-4">
                <p className="text-sm text-fuchsia-100">
                  Spustí týmovou výzvu s názvem podle aktuálního ročního období ({SEASON_EVENT_LABELS[getCurrentSeasonKey()]}).
                  Cíl je {SEASONAL_EVENT_DEFAULTS.target} schválených úkolů celou rodinou za {SEASONAL_EVENT_DEFAULTS.days} dní.
                  Když se splní, dostane každý člen rodiny {SEASONAL_EVENT_DEFAULTS.bonus_xp} XP a {SEASONAL_EVENT_DEFAULTS.bonus_gold} zlata.
                </p>
                <button
                  type="button"
                  onClick={() => handleCreateSeasonalChallenge()}
                  disabled={creatingSeasonalChallenge}
                  className="mt-3 rounded-2xl border border-fuchsia-400/40 bg-fuchsia-400/10 px-4 py-2 text-sm font-bold text-fuchsia-100 transition hover:bg-fuchsia-400/20 disabled:opacity-60"
                >
                  {creatingSeasonalChallenge ? "Spouštím..." : `Spustit ${SEASON_EVENT_LABELS[getCurrentSeasonKey()]}`}
                </button>
              </div>

              <div className="space-y-3">
                {challenges.length === 0 ? (
                  <p className="text-sm text-slate-400">Zatím nejsou žádné aktivní ani nedávné výzvy.</p>
                ) : (
                  challenges.map((challenge) => (
                    <article key={challenge.id} className="rounded-2xl border border-amber-400/20 bg-slate-950/50 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-amber-100">{challenge.title}</div>
                          <div className="text-xs text-amber-200/80">
                            {challenge.current_progress}/{challenge.target} • bonus {challenge.bonus_xp} XP + {challenge.bonus_gold} gold
                          </div>
                          <div className="mt-1 h-2 w-full rounded-full bg-slate-800">
                            <div
                              className="h-2 rounded-full bg-amber-300"
                              style={{ width: `${Math.min(100, Math.round(((challenge.current_progress || 0) / Math.max(1, challenge.target)) * 100))}%` }}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteChallenge(challenge.id)}
                          disabled={deletingChallengeId === challenge.id}
                          className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-60"
                        >
                          {deletingChallengeId === challenge.id ? "Mazání..." : "Smazat"}
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
              )}

            {adminTab === "family" && (
              <>
                <QuietHoursSettings />
                <ChangePinPanel />
                <DataPrivacyPanel />
              </>
            )}
          </div>
        </div>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-950/95 px-2 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-4 gap-1">
          {ADMIN_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setAdminTab(item.id)}
              aria-label={`Záložka ${item.label}`}
              aria-current={adminTab === item.id ? "page" : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl text-xs font-bold transition ${
                adminTab === item.id ? "bg-cyan-500/20 text-cyan-100" : "text-slate-400 hover:bg-slate-900"
              }`}
            >
              <span className="text-xl leading-none">{item.icon}</span>
              <span className="mt-1">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

export default Admin;
