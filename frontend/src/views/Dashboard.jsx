import React, { useEffect, useMemo, useRef, useState } from "react";
import { DASHBOARD_MESSAGES } from "../constants/messages";
import {
  DASHBOARD_TAB_FAMILY,
  DASHBOARD_TAB_MISSIONS,
  DASHBOARD_TAB_SHOP,
  DASHBOARD_TABS,
} from "../constants/ui";
import { useUser } from "../context/UserContext";
import Avatar from "../components/Avatar";
import ConfettiReward from "../components/ConfettiReward";
import ProgressBar from "../components/ProgressBar";
import InstallAppButton from "../components/InstallAppButton";
import PushSubscribeButton from "../components/PushSubscribeButton";
import UpcomingPlan from "../components/UpcomingPlan";
import DayPlan, { isExtraTask } from "../components/DayPlan";
import XpStrip from "../components/XpStrip";
import PlayerCard from "../components/PlayerCard";
import SavingsGoal from "../components/SavingsGoal";
import BadgeShelf from "../components/BadgeShelf";
import DailyChest from "../components/DailyChest";
import CelebrationPop from "../components/CelebrationPop";
import NewBadgePop from "../components/NewBadgePop";
import ParentNotes from "../components/ParentNotes";
import ChangePinPanel from "../components/ChangePinPanel";
import FamilyGoalCard from "../components/FamilyGoalCard";
import QuietHoursSettings from "../components/QuietHoursSettings";
import WeeklyOverview from "../components/WeeklyOverview";
import WishesPanel from "../components/WishesPanel";
import Shop from "./Shop";
import { getErrorMessage } from "../utils/errors";

const LEAGUE_STYLES = {
  bronze: {
    name: "Bronzová liga",
    heroBadge: "border-yellow-300/90 bg-yellow-700/75 text-yellow-50 shadow-lg shadow-yellow-500/50",
    rankBadge: "border-yellow-400/60 bg-yellow-400 text-slate-950",
    rankCard: "border-yellow-400/60 bg-slate-800/80",
    heroGlow: "from-yellow-500/40 via-orange-500/20 to-slate-950/90",
  },
  silver: {
    name: "Stříbrná liga",
    heroBadge: "border-slate-200/90 bg-slate-700/75 text-slate-50 shadow-lg shadow-slate-400/40",
    rankBadge: "border-slate-300/60 bg-slate-300 text-slate-950",
    rankCard: "border-slate-400/60 bg-slate-800/80",
    heroGlow: "from-slate-400/40 via-cyan-500/20 to-slate-950/90",
  },
  gold: {
    name: "Zlatá liga",
    heroBadge: "border-yellow-300/90 bg-amber-700/75 text-yellow-50 shadow-lg shadow-yellow-500/60",
    rankBadge: "border-yellow-300/70 bg-yellow-300 text-slate-950 font-black",
    rankCard: "border-yellow-400/60 bg-slate-800/80",
    heroGlow: "from-yellow-400/45 via-amber-500/25 to-slate-950/90",
  },
  diamond: {
    name: "Diamantová liga",
    heroBadge: "border-cyan-300/90 bg-cyan-800/75 text-cyan-50 shadow-lg shadow-cyan-500/50",
    rankBadge: "border-cyan-300/70 bg-cyan-300 text-slate-950 font-black",
    rankCard: "border-cyan-400/60 bg-slate-800/80",
    heroGlow: "from-cyan-400/45 via-blue-500/25 to-slate-950/90",
  },
  mythic: {
    name: "Mytická liga",
    heroBadge: "border-fuchsia-300/90 bg-fuchsia-800/75 text-fuchsia-50 shadow-lg shadow-fuchsia-500/60",
    rankBadge: "border-fuchsia-300/70 bg-fuchsia-300 text-slate-950 font-black",
    rankCard: "border-fuchsia-400/60 bg-slate-800/80",
    heroGlow: "from-fuchsia-500/45 via-violet-600/30 to-slate-950/90",
  },
};

const AVATAR_RARITY_STYLES = {
  common: {
    name: "Common",
    heroBadge: "border-slate-300/80 bg-slate-700/75 text-slate-50",
    rankBadge: "border-slate-400/50 bg-slate-100 text-slate-900",
  },
  rare: {
    name: "Rare",
    heroBadge: "border-cyan-300/80 bg-cyan-800/75 text-cyan-50",
    rankBadge: "border-cyan-400/60 bg-cyan-100 text-cyan-900",
  },
  epic: {
    name: "Epic",
    heroBadge: "border-violet-300/80 bg-violet-800/75 text-violet-50",
    rankBadge: "border-violet-400/60 bg-violet-100 text-violet-900",
  },
  legendary: {
    name: "Legendary",
    heroBadge: "border-yellow-300/80 bg-amber-700/75 text-yellow-50",
    rankBadge: "border-yellow-400/60 bg-yellow-100 text-yellow-900",
  },
};

function getLeagueByXp(xp = 0) {
  if (xp >= 800) return "mythic";
  if (xp >= 500) return "diamond";
  if (xp >= 250) return "gold";
  if (xp >= 100) return "silver";
  return "bronze";
}

// Zmensi fotku v prohlizeci (max strana maxSide, JPEG), aby se do DB a seznamu uloha jen male data.
// Kdyz se zmenseni nepovede, vrati puvodni data URL.
async function compressImageFile(file, maxSide, quality) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  }).catch(() => "");

  if (!dataUrl || typeof document === "undefined" || typeof Image === "undefined") {
    return dataUrl;
  }

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = dataUrl;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } catch (error) {
    return dataUrl;
  }
}

function getAvatarRarity(avatarValue) {
  if (!avatarValue) return "common";
  if (typeof avatarValue === "string" && avatarValue.startsWith("data:image")) {
    return "legendary";
  }
  if (["🤖", "🦁", "🐼"].includes(avatarValue)) return "epic";
  if (["😎", "🦊", "🐱"].includes(avatarValue)) return "rare";
  return "common";
}

function StatCard({ label, value, tone = "yellow" }) {
  const tones = {
    yellow: "border-yellow-400/85 bg-yellow-900/70 text-yellow-50 shadow-lg shadow-yellow-500/40",
    cyan: "border-cyan-400/85 bg-cyan-900/70 text-cyan-50 shadow-lg shadow-cyan-500/40",
    emerald: "border-lime-400/85 bg-lime-900/70 text-lime-50 shadow-lg shadow-lime-500/40",
    amber: "border-orange-400/85 bg-orange-900/70 text-orange-50 shadow-lg shadow-orange-500/40",
    violet: "border-fuchsia-400/85 bg-fuchsia-900/70 text-fuchsia-50 shadow-lg shadow-fuchsia-500/40",
  };

  return (
    <div className={`rounded-2xl border p-3 font-black uppercase tracking-wider ${tones[tone]}`}>
      <div className="text-[11px] font-bold uppercase tracking-[0.16em] opacity-70">{label}</div>
      <div className="mt-1 text-2xl font-black">{value}</div>
    </div>
  );
}

function QuestChip({ icon, label, value, accent = "bg-white/70 text-slate-900" }) {
  return (
    <div className={`rounded-2xl border border-white/60 px-3 py-2 shadow-sm ${accent}`}>
      <div className="text-[11px] font-bold uppercase tracking-[0.16em] opacity-70">{label}</div>
      <div className="mt-1 flex items-center gap-2 text-sm font-black">
        <span>{icon}</span>
        <span>{value}</span>
      </div>
    </div>
  );
}

// Rutina = denní úkol nebo instance opakovaného úkolu (vytvořená plánovačem).
function isRoutineTask(task) {
  return Boolean(task.is_daily) || task.parent_task_id != null;
}

function Dashboard({
  user,
  tasks,
  rewards,
  purchases,
  familyStats = null,
  achievements = [],
  seasonProgress = null,
  challenges = [],
  onCompleteTask,
  onBuyReward,
  onDataChanged,
}) {
  const { api, setUser } = useUser();
  const [activeTaskId, setActiveTaskId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showConfetti, setShowConfetti] = useState(false);
  const [celebration, setCelebration] = useState(null);
  const [chestRefresh, setChestRefresh] = useState(0);
  const [newBadges, setNewBadges] = useState([]);
  const [tab, setTab] = useState(DASHBOARD_TAB_MISSIONS);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [showLevelUpBanner, setShowLevelUpBanner] = useState(false);
  const [proofDraft, setProofDraft] = useState({
    taskId: null,
    title: "",
    text: "",
    mediaDataUrl: "",
    fileName: "",
  });
  const [proofSubmitting, setProofSubmitting] = useState(false);
  const proofFileInputRef = useRef(null);
  const [avatar, setAvatar] = useState({
    image: user?.avatar || ":)",
    name: user?.username || "Hráč",
  });

  const level = Math.floor((user?.xp || 0) / 100) + 1;
  const previousLevelRef = useRef(level);
  const currentLevelXp = (user?.xp || 0) % 100;
  const todayDailyTasks = useMemo(
    () =>
      tasks
        .filter((task) => isRoutineTask(task) && !task.is_completed)
        .sort((a, b) => (a.assignee_name || "").localeCompare(b.assignee_name || "")),
    [tasks]
  );
  // Plán dne: dnešní rutiny včetně splněných (starší splněné se nepočítají).
  const todayPlanTasks = useMemo(() => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return tasks
      .filter((task) => isRoutineTask(task) && (!task.is_completed || task.due_date === todayKey))
      .sort((a, b) => (a.assignee_name || "").localeCompare(b.assignee_name || ""));
  }, [tasks]);
  const extraTasks = useMemo(
    () => tasks.filter((task) => !isRoutineTask(task) && !task.is_completed),
    [tasks]
  );
  // Mimořádné úkoly (otevřené i odeslané ke schválení) jdou do stejného plánu jako rutiny.
  const planTasks = useMemo(
    () => [
      ...todayPlanTasks,
      ...tasks.filter((task) => isExtraTask(task) && !task.approved),
    ],
    [tasks, todayPlanTasks]
  );
  // Dnešní rutiny dítěte (stejně jako je počítá server pro denní truhlu).
  const todayRoutineCounts = useMemo(() => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const mine = tasks.filter((task) => task.parent_task_id != null && task.due_date === todayKey);
    return { total: mine.length, done: mine.filter((task) => task.is_completed).length };
  }, [tasks]);
  const avgTaskGold = useMemo(() => {
    const paying = tasks.filter((task) => !task.approved && (task.gold || 0) > 0);
    if (paying.length === 0) return 0;
    return Math.max(1, Math.round(paying.reduce((sum, task) => sum + task.gold, 0) / paying.length));
  }, [tasks]);
  const waitingApprovalTasks = useMemo(
    () => tasks.filter((task) => task.is_completed && !task.approved),
    [tasks]
  );
  const completedTasks = useMemo(() => tasks.filter((task) => task.approved), [tasks]);
  const myLeagueKey = getLeagueByXp(user?.xp || 0);
  const myLeague = LEAGUE_STYLES[myLeagueKey];
  const myRarityKey = getAvatarRarity(avatar.image);
  const myRarity = AVATAR_RARITY_STYLES[myRarityKey];
  const totalOpenTasks = todayDailyTasks.length + extraTasks.length;
  const totalTaskPool = totalOpenTasks + completedTasks.length;
  const completionPercent = totalTaskPool > 0 ? Math.round((completedTasks.length / totalTaskPool) * 100) : 0;
  const nextStreakGoal = user?.current_streak >= 14 ? 30 : user?.current_streak >= 7 ? 14 : user?.current_streak >= 3 ? 7 : 3;
  const daysToGoal = Math.max(0, nextStreakGoal - (user?.current_streak || 0));
  useEffect(() => {
    if (level > previousLevelRef.current) {
      setShowLevelUpBanner(true);
      const timer = window.setTimeout(() => setShowLevelUpBanner(false), 2600);
      previousLevelRef.current = level;
      return () => window.clearTimeout(timer);
    }

    previousLevelRef.current = level;
    return undefined;
  }, [level]);

  // Nový odznak: první načtení jen uloží stav, další odznaky se oslaví.
  useEffect(() => {
    if (!user?.id || achievements.length === 0) return;
    const key = `fq_badges_seen_${user.id}`;
    let seen = null;
    try {
      const raw = window.localStorage.getItem(key);
      seen = raw === null ? null : JSON.parse(raw);
    } catch {
      seen = null;
    }
    const unlocked = achievements.filter((item) => item.unlocked);
    const save = () => {
      try {
        window.localStorage.setItem(key, JSON.stringify(unlocked.map((item) => item.id)));
      } catch {
        // bez localStorage se oslava jen může zopakovat
      }
    };
    if (!Array.isArray(seen)) {
      save();
      return;
    }
    const fresh = unlocked.filter((item) => !seen.includes(item.id));
    if (fresh.length > 0) {
      save();
      setNewBadges(fresh);
      setShowConfetti(true);
      window.setTimeout(() => setShowConfetti(false), 2600);
    }
  }, [achievements, user?.id]);

  function openProofComposer(task) {
    setProofDraft({
      taskId: task.id,
      title: task.title || "Úkol",
      text: "",
      mediaDataUrl: "",
      fileName: "",
    });
  }

  function closeProofComposer() {
    setProofDraft({
      taskId: null,
      title: "",
      text: "",
      mediaDataUrl: "",
      fileName: "",
    });
    setProofSubmitting(false);
  }

  function handlePickProofPhoto() {
    proofFileInputRef.current?.click();
  }

  function handleProofFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const fileName = file.name || "dukaz.jpg";
    event.target.value = "";
    compressImageFile(file, 1280, 0.75).then((nextImage) => {
      if (!nextImage) {
        return;
      }
      setProofDraft((current) => ({
        ...current,
        mediaDataUrl: nextImage,
        fileName,
      }));
    });
  }

  async function executeTaskCompletion(taskId) {
    const response = await onCompleteTask(taskId);
    setMessage(response.detail);

    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 800;
      oscillator.type = "sine";

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.1);
    } catch {
      // Ignore audio errors on unsupported browsers.
    }

    if (navigator.vibrate) {
      navigator.vibrate([100, 50, 100]);
    }

    const finished = tasks.find((item) => item.id === taskId);
    const remainingRoutines = tasks.filter(
      (item) => item.id !== taskId && item.parent_task_id != null && !item.is_completed && item.due_date === finished?.due_date
    ).length;
    const dayDone = Boolean(finished?.parent_task_id != null && remainingRoutines === 0 && todayRoutineCounts.total > 0);
    setCelebration({
      id: Date.now(),
      xp: finished?.xp || 0,
      gold: finished?.gold || 0,
      dayDone,
    });
    setChestRefresh((value) => value + 1);
    if (response?.task?.approved || dayDone) {
      setShowConfetti(true);
      window.setTimeout(() => setShowConfetti(false), dayDone ? 2600 : 1800);
    }
  }

  async function submitProofAndComplete(taskId) {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) {
      setError("Úkol se nepodařilo najít.");
      return;
    }

    const normalizedProofText = proofDraft.text.trim() || (proofDraft.mediaDataUrl ? `Fotodůkaz k úkolu: ${task.title}` : "");
    if (!normalizedProofText) {
      setError("U tohoto úkolu vyplň alespoň krátký popis nebo přidej fotku důkazu.");
      return;
    }

    setProofSubmitting(true);
    setActiveTaskId(taskId);
    setError("");
    setMessage("");

    try {
      // Backend důkazem úkol rovnou označí jako splněný (čeká na schválení rodičem).
      await api(`/game/submit-proof/${taskId}`, {
        method: "POST",
        body: {
          proof_text: normalizedProofText,
          proof_media_url: proofDraft.mediaDataUrl || null,
        },
      });
      closeProofComposer();
      setMessage("Důkaz byl odeslán. Úkol čeká na schválení rodičem.");
      if (onDataChanged) {
        await onDataChanged();
      }
    } catch (proofError) {
      setError(getErrorMessage(proofError, DASHBOARD_MESSAGES.completeTaskError));
    } finally {
      setProofSubmitting(false);
      setActiveTaskId(null);
    }
  }

  async function handleCompleteTask(taskId) {
    setActiveTaskId(taskId);
    setMessage("");
    setError("");

    try {
      const task = tasks.find((item) => item.id === taskId);

      if (task?.requires_proof && !task?.proof_submitted_at) {
        openProofComposer(task);
        return;
      }

      await executeTaskCompletion(taskId);
    } catch (completeError) {
      setError(getErrorMessage(completeError, DASHBOARD_MESSAGES.completeTaskError));
    } finally {
      setActiveTaskId(null);
    }
  }

  async function updateAvatarOnBackend(newAvatar) {
    try {
      setError("");
      const updated = await api(`/users/${user.id}`, {
        method: "PUT",
        body: { avatar: newAvatar },
      });
      setUser(updated);
      setMessage(DASHBOARD_MESSAGES.saveAvatarSuccess);
    } catch (avatarError) {
      setError(getErrorMessage(avatarError, DASHBOARD_MESSAGES.saveAvatarError));
    }
  }

  function handleAvatarChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    compressImageFile(file, 256, 0.8).then((nextImage) => {
      if (!nextImage) {
        return;
      }
      setAvatar((prev) => ({ ...prev, image: nextImage }));
      updateAvatarOnBackend(nextImage);
      setShowAvatarPicker(false);
    });
  }

  function handleEmojiPick(emoji) {
    setAvatar((prev) => ({ ...prev, image: emoji }));
    updateAvatarOnBackend(emoji);
    setShowAvatarPicker(false);
  }

  const avatarPicker = showAvatarPicker ? (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-cyan-400/40 bg-slate-900 p-3">
      <div className="flex flex-wrap justify-center gap-2">
        {["😀", "😎", "🤖", "🐶", "🐱", "🦊", "🐼", "🦁"].map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="text-2xl transition hover:scale-125"
            onClick={() => handleEmojiPick(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
      <label className="mt-2 block text-xs font-semibold text-cyan-100">
        Nebo vlastní obrázek
        <input type="file" accept="image/*" className="mt-1 block" onChange={handleAvatarChange} />
      </label>
      <button
        type="button"
        className="mt-2 text-xs text-cyan-300 underline"
        onClick={() => setShowAvatarPicker(false)}
      >
        Zavřít
      </button>
    </div>
  ) : null;

  return (
    <div
      className={`relative min-h-screen overflow-hidden px-4 pb-28 pt-4 ${
        "bg-stone-100"
      }`}
    >
      <ConfettiReward show={showConfetti} />
      <CelebrationPop celebration={celebration} onDone={() => setCelebration(null)} />
      <NewBadgePop badges={newBadges} onDone={() => setNewBadges([])} />
      <div className="relative z-10 mx-auto flex max-w-6xl flex-col gap-6">
        <div className="flex flex-wrap items-start justify-end gap-2">
          <InstallAppButton variant="light" />
          <PushSubscribeButton />
        </div>
        {proofDraft.taskId ? (
          <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 px-4 py-6 backdrop-blur-sm">
            <div className="w-full max-w-xl rounded-3xl border border-cyan-300/60 bg-slate-900 p-5 shadow-2xl">
              <h2 className="text-xl font-black text-cyan-100">Důkaz splnění úkolu</h2>
              <p className="mt-1 text-sm text-slate-300">Mise: {proofDraft.title}</p>

              <label className="mt-4 block text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200">
                Co jsi splnil/a
                <textarea
                  value={proofDraft.text}
                  onChange={(event) =>
                    setProofDraft((current) => ({ ...current, text: event.target.value }))
                  }
                  placeholder="Napiš krátce, co jsi dnes udělal/a..."
                  className="mt-2 min-h-24 w-full rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-cyan-400"
                />
              </label>

              <input
                ref={proofFileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleProofFileChange}
              />

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handlePickProofPhoto}
                  className="rounded-2xl border border-emerald-400/50 bg-emerald-500/20 px-4 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-500/30"
                >
                  Otevřít fotoaparát a vyfotit důkaz
                </button>
              </div>

              {proofDraft.mediaDataUrl ? (
                <div className="mt-4 rounded-2xl border border-slate-700 bg-slate-950/70 p-3">
                  <div className="text-xs font-semibold text-slate-300">
                    Přiložená fotka: {proofDraft.fileName || "dukaz.jpg"}
                  </div>
                  <img
                    src={proofDraft.mediaDataUrl}
                    alt="Důkaz splnění"
                    className="mt-2 max-h-64 w-full rounded-xl object-contain"
                  />
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => submitProofAndComplete(proofDraft.taskId)}
                  disabled={proofSubmitting}
                  className="rounded-2xl border border-cyan-400/50 bg-cyan-500/20 px-4 py-2 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {proofSubmitting ? "Odesílám důkaz..." : "Odeslat důkaz a dokončit úkol"}
                </button>
                <button
                  type="button"
                  onClick={closeProofComposer}
                  disabled={proofSubmitting}
                  className="rounded-2xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Zrušit
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {message ? (
          <div className="rounded-2xl border border-yellow-400/60 bg-yellow-100/80 px-4 py-3 text-sm font-semibold text-yellow-950">
            {message}
          </div>
        ) : null}
        {showLevelUpBanner ? (
          <div className="animate-pulse rounded-2xl border border-cyan-300/70 bg-cyan-100 px-4 py-3 text-sm font-black text-cyan-950 shadow-lg">
            LEVEL UP! Jsi na levelu {level}. Pokračuj v tempu.
          </div>
        ) : null}
        {error ? (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-100/80 px-4 py-3 text-sm font-semibold text-rose-900">
            {error}
          </div>
        ) : null}

        {tab !== DASHBOARD_TAB_MISSIONS ? (
          <XpStrip
            level={level}
            levelXp={currentLevelXp}
            gold={user?.gold || 0}
            streak={user?.current_streak || 0}
          />
        ) : null}

        {tab === DASHBOARD_TAB_MISSIONS ? (
          <section className="mx-auto w-full max-w-2xl space-y-6">
            {avatarPicker}
            <PlayerCard
              name={avatar.name}
              avatar={
                <button
                  type="button"
                  onClick={() => setShowAvatarPicker((value) => !value)}
                  aria-label="Změnit avatar"
                  className="block rounded-full transition hover:scale-105"
                >
                  <Avatar name={avatar.name} image={avatar.image} showName={false} />
                </button>
              }
              level={level}
              levelXp={currentLevelXp}
              totalXp={user?.xp || 0}
              gold={user?.gold || 0}
              streak={user?.current_streak || 0}
              leagueName={myLeague?.name}
            />
            <ParentNotes api={api} userId={user?.id} refreshKey={chestRefresh} />
            <DayPlan
              tasks={planTasks}
              title="Dnešní mise"
              isParent={user?.role === "parent"}
              currentUserId={user?.id}
              activeTaskId={activeTaskId}
              onComplete={handleCompleteTask}
            />

            <DailyChest
              api={api}
              refreshKey={chestRefresh}
              onOpened={(response) => {
                if (response?.user) setUser(response.user);
                setShowConfetti(true);
                window.setTimeout(() => setShowConfetti(false), 2200);
                onDataChanged?.();
              }}
            />

            <SavingsGoal userId={user?.id} rewards={rewards || []} gold={user?.gold || 0} avgTaskGold={avgTaskGold} />

            <BadgeShelf achievements={achievements} />

            <UpcomingPlan api={api} />

            {(challenges && challenges.length > 0) || seasonProgress ? (
              <section className="space-y-2">
                <h2 className="text-sm text-stone-500">🏆 Rodina a sezóna</h2>
                {(challenges || []).map((challenge) => (
                  <div key={challenge.id} className="rounded-2xl bg-white p-3">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-stone-900">{challenge.title}</span>
                      <span className="shrink-0 text-xs text-stone-600">
                        {challenge.current_progress || 0} / {challenge.target}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200">
                      <div
                        className="h-1.5 rounded-full bg-fuchsia-500"
                        style={{ width: `${Math.min(100, ((challenge.current_progress || 0) / challenge.target) * 100)}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      Společný bonus +{challenge.bonus_xp} XP
                      {challenge.bonus_gold > 0 ? ` a +${challenge.bonus_gold} zlata` : ""}
                    </p>
                  </div>
                ))}
                {seasonProgress ? (
                  <div className="rounded-2xl bg-white p-3">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-stone-900">
                        Season Pass · level {seasonProgress.pass_level}
                      </span>
                      <span className="shrink-0 text-xs text-stone-600">
                        {seasonProgress.pass_level_progress_xp}/{seasonProgress.pass_level_target_xp} XP
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200">
                      <div
                        className="h-1.5 rounded-full bg-cyan-600"
                        style={{
                          width: `${Math.min(100, (seasonProgress.pass_level_progress_xp / Math.max(1, seasonProgress.pass_level_target_xp)) * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      {seasonProgress.season_label} · den {seasonProgress.season_day}/{seasonProgress.season_length_days}
                    </p>
                  </div>
                ) : null}
              </section>
            ) : null}
          </section>
        ) : null}


        {tab === DASHBOARD_TAB_SHOP ? (
          <Shop
            user={user}
            rewards={rewards}
            purchases={purchases}
            onBuyReward={onBuyReward}
          />
        ) : null}

        {tab === DASHBOARD_TAB_SHOP ? <WishesPanel onChanged={onDataChanged} /> : null}

        {tab === DASHBOARD_TAB_FAMILY ? (
          <section className="mx-auto w-full max-w-2xl space-y-6 text-stone-900">
            <h1 className="text-2xl font-black">Rodina</h1>

            <div className="grid grid-cols-3 gap-2">
              {[
                ["Členové", familyStats?.members || 0],
                ["Celkem XP", familyStats?.total_xp || 0],
                ["Hotové úkoly", familyStats?.completed_tasks || 0],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-white p-3">
                  <div className="text-xs text-stone-500">{label}</div>
                  <div className="text-2xl font-black">{value}</div>
                </div>
              ))}
            </div>

            <section className="space-y-2">
              <h2 className="text-sm text-stone-500">🏅 Achievementy</h2>
              {achievements.length > 0 ? (
                achievements.map((item) => (
                  <article
                    key={item.id}
                    className={`rounded-2xl bg-white p-3 ${item.unlocked ? "" : "opacity-80"}`}
                  >
                    <div className="flex items-center gap-3">
                      {item.icon ? <span className="text-2xl leading-none">{item.icon}</span> : null}
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">{item.title}</div>
                        <div className="text-sm text-stone-600">{item.description}</div>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-bold ${item.unlocked ? "text-emerald-700" : "text-stone-500"}`}
                      >
                        {item.unlocked ? "odemčeno" : `${item.progress}/${item.target}`}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200">
                      <div
                        className={`h-1.5 rounded-full ${item.unlocked ? "bg-emerald-600" : "bg-amber-500"}`}
                        style={{ width: `${Math.min(100, Math.round((item.progress / item.target) * 100))}%` }}
                      />
                    </div>
                  </article>
                ))
              ) : (
                <p className="rounded-2xl bg-white p-4 text-sm text-stone-600">Achievementy zatím nejsou dostupné.</p>
              )}
            </section>
          </section>
        ) : null}

        {tab === DASHBOARD_TAB_FAMILY ? (
          <div className="mx-auto w-full max-w-2xl space-y-6">
            <FamilyGoalCard isParent={user?.role === "parent"} />
            <WeeklyOverview />
            <details className="rounded-2xl bg-white p-4">
              <summary className="cursor-pointer text-sm font-black text-stone-700">⚙️ Nastavení</summary>
              <div className="mt-4 space-y-4">
                <QuietHoursSettings />
                <ChangePinPanel />
              </div>
            </details>
          </div>
        ) : null}
      </div>
      <nav
      className={`fixed inset-x-0 bottom-0 z-40 border-t px-2 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur ${
        "border-stone-300 bg-stone-100/95"
      }`}
    >
      <div className="mx-auto grid max-w-3xl grid-cols-3 gap-1">
        {DASHBOARD_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            aria-label={`Záložka ${item.label}`}
            aria-current={tab === item.id ? "page" : undefined}
            className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl text-xs font-bold transition ${
              tab === item.id ? "bg-emerald-600/15 text-emerald-900" : "text-stone-500 hover:bg-stone-200"
            }`}
          >
            <span className="text-xl leading-none" aria-hidden="true">
              {item.id === DASHBOARD_TAB_MISSIONS ? "🎯" : item.id === DASHBOARD_TAB_SHOP ? "🎁" : "🛡️"}
            </span>
            <span className="mt-1">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  </div>
  );
}

export default Dashboard;
