"use client";

import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import type { EventClickArg } from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import luxon3Plugin from "@fullcalendar/luxon3";
import { useAppFeedback } from "@/components/AppFeedback";
import { ApplicationRoster, withApplicationQueue } from "@/lib/application-roster";
import { LatestRequest } from "@/lib/async-state";
import { usePendingActions } from "@/lib/use-pending-actions";
import { koreaDateInputValue } from "@/lib/attendance-range";
import type { AdminCalendarEvent, AttendanceEvent, AttendanceRanking, ClubApplication, ClubEvent, ClubMember, EventType } from "@/lib/club-types";

async function adminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json() as T & { message?: string };
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (response.status === 401) window.location.assign("/admin/login");
  if (!response.ok) throw new Error(body.message ?? "요청을 처리하지 못했습니다.");
  return body;
}

const eventColor = (type: EventType) => type === "normal" ? "#3b82f6" : type === "lesson" ? "#8b5cf6" : type === "lightning" ? "#f59e0b" : "#ec4899";
const isAttendanceManagedEvent = (event: Pick<ClubEvent, "type">) => event.type !== "special" && event.type !== "lightning";
const firstDayOfCurrentKoreaMonth = () => `${koreaDateInputValue().slice(0, 7)}-01`;
const hourOptions = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const toDateTimeValue = (date: string, hour: string, minute: string) => `${date}T${hour}:${minute}:00`;
const toCalendarEvent = (event: ClubEvent): AdminCalendarEvent => ({ ...event, start: event.start_at, end: event.end_at ?? undefined, color: eventColor(event.type) });

type HalfHourDateTimePickerProps = {
  label: string;
  date: string;
  hour: string;
  minute: string;
  onDateChange: (value: string) => void;
  onHourChange: (value: string) => void;
  onMinuteChange: (value: string) => void;
};

type AdminSiteSettings = {
  bankName: string;
  bankAccount: string;
  accountHolder: string;
  adminPasswordManagedHere: boolean;
  guestPasswordManagedHere: boolean;
};

const defaultSiteSettings: AdminSiteSettings = {
  bankName: "카카오뱅크",
  bankAccount: "3333335748122",
  accountHolder: "김민성",
  adminPasswordManagedHere: false,
  guestPasswordManagedHere: false,
};

function HalfHourDateTimePicker({ label, date, hour, minute, onDateChange, onHourChange, onMinuteChange }: HalfHourDateTimePickerProps) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-500 mb-2">{label}</label>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_96px_96px] gap-2">
        <input type="date" value={date} onChange={(event) => onDateChange(event.target.value)} className="w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-pink-400 font-bold text-sm transition-colors" aria-label={`${label} 날짜`} />
        <select value={hour} onChange={(event) => onHourChange(event.target.value)} className="w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-pink-400 font-bold text-sm transition-colors" aria-label={`${label} 시`}>
          {hourOptions.map((option) => <option key={option} value={option}>{option}시</option>)}
        </select>
        <select value={minute} onChange={(event) => onMinuteChange(event.target.value)} className="w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-pink-400 font-bold text-sm transition-colors" aria-label={`${label} 분`}>
          <option value="00">00분</option>
          <option value="30">30분</option>
        </select>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const router = useRouter();
  const { showToast, askForConfirmation, feedbackUi } = useAppFeedback();
  const { run, isPending } = usePendingActions();
  const rankingRequest = useRef(new LatestRequest());
  const [isRankingLoading, setIsRankingLoading] = useState(false);
  const [rankingError, setRankingError] = useState<string | null>(null);
  const [isEventsLoading, setIsEventsLoading] = useState(true);
  const [isMembersLoading, setIsMembersLoading] = useState(true);
  const [isSettingsLoading, setIsSettingsLoading] = useState(true);
  
  // 🔥 'fees' 탭을 'submission' (제출 확인)으로 유지/확장
  const [adminTab, setAdminTab] = useState<"calendar" | "daily" | "submission" | "monthly" | "members" | "register" | "special" | "executives" | "settings">("daily");
  
  const [events, setEvents] = useState<AdminCalendarEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selectedEventTitle, setSelectedEventTitle] = useState<string>("");
  const [selectedEventDate, setSelectedEventDate] = useState<Date | null>(null);
  const [roster] = useState(() => new ApplicationRoster());
  const rosterState = useSyncExternalStore(roster.subscribe, roster.getSnapshot, roster.getSnapshot);
  const applicants = withApplicationQueue(rosterState.rows, events.find((event) => event.id === selectedEventId)?.max_capacity ?? 50);
  
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [bulkMemberNames, setBulkMemberNames] = useState("");
  const [newMemberType, setNewMemberType] = useState<"member" | "ob">("member");
  const [memberDirectoryTab, setMemberDirectoryTab] = useState<"member" | "ob">("member");

  const [newExecName, setNewExecName] = useState(""); 
  const [newExecRole, setNewExecRole] = useState("임원진");

  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth() + 1);
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  
  const [monthlyRanking, setMonthlyRanking] = useState<AttendanceRanking[]>([]);
  const [monthEventsList, setMonthEventsList] = useState<AttendanceEvent[]>([]);
  const [attendanceViewMode, setAttendanceViewMode] = useState<"month" | "range">("month");
  const [attendanceDateRange, setAttendanceDateRange] = useState<{ startDate: string; endDate: string } | null>(null);
  const [attendanceStartDate, setAttendanceStartDate] = useState(firstDayOfCurrentKoreaMonth);
  const [attendanceEndDate, setAttendanceEndDate] = useState(koreaDateInputValue);

  const [regYear, setRegYear] = useState(new Date().getFullYear());
  const [regMonth, setRegMonth] = useState(new Date().getMonth() + 1);
  const [regDates, setRegDates] = useState<string[]>([]); 
  const [regLocation, setRegLocation] = useState("구체");
  const [regCapacity, setRegCapacity] = useState(50);
  const [regAllowGuests, setRegAllowGuests] = useState(true);

  const [siteSettings, setSiteSettings] = useState<AdminSiteSettings>(defaultSiteSettings);
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [newAdminPasswordConfirmation, setNewAdminPasswordConfirmation] = useState("");
  const [newGuestPassword, setNewGuestPassword] = useState("");
  const [newGuestPasswordConfirmation, setNewGuestPasswordConfirmation] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editEventId, setEditEventId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCapacity, setEditCapacity] = useState(50);
  const [editCountAttendance, setEditCountAttendance] = useState(true);
  const [editExecs, setEditExecs] = useState<string[]>([]);
  const [editAllowGuests, setEditAllowGuests] = useState(true);
  const [editEventType, setEditEventType] = useState<EventType>("normal");

  const [isEditAppModalOpen, setIsEditAppModalOpen] = useState(false);
  const [editAppTarget, setEditAppTarget] = useState<ClubApplication | null>(null);

  const [spEventTitle, setSpEventTitle] = useState("");
  const [spEventType, setSpEventType] = useState<"special" | "lightning">("special");
  const [spEventStartDay, setSpEventStartDay] = useState("");
  const [spEventStartHour, setSpEventStartHour] = useState("19");
  const [spEventStartMinute, setSpEventStartMinute] = useState("00");
  const [spEventEndDay, setSpEventEndDay] = useState("");
  const [spEventEndHour, setSpEventEndHour] = useState("22");
  const [spEventEndMinute, setSpEventEndMinute] = useState("00");
  const [spEventLocation, setSpEventLocation] = useState("");
  const [spEventCapacity, setSpEventCapacity] = useState(50);
  const [spEventAfterparty, setSpEventAfterparty] = useState(false);
  const [spEventAllowRegistration, setSpEventAllowRegistration] = useState(true);
  const [spEventRegistrationStartDay, setSpEventRegistrationStartDay] = useState("");
  const [spEventRegistrationStartHour, setSpEventRegistrationStartHour] = useState("19");
  const [spEventRegistrationStartMinute, setSpEventRegistrationStartMinute] = useState("00");

  const executives = members
    .filter(m => ['회장', '부회장', '임원진'].includes(m.user_type))
    .sort((a, b) => {
      const roleOrder: Record<string, number> = { '회장': 1, '부회장': 2, '임원진': 3 };
      return (roleOrder[a.user_type] || 4) - (roleOrder[b.user_type] || 4);
    });

  const clubMembers = members.filter(m => m.user_type !== 'ob');
  const obMembers = members.filter(m => m.user_type === 'ob');
  const displayedMembers = memberDirectoryTab === "member" ? clubMembers : obMembers;

  useEffect(() => {
    void fetchEvents().catch((error: Error) => showToast(error.message, "error")).finally(() => setIsEventsLoading(false));
    void fetchMembers().catch((error: Error) => showToast(error.message, "error")).finally(() => setIsMembersLoading(false));
    void fetchSiteSettings();
  }, []);

  useEffect(() => {
    if (adminTab === "register") {
      const daysInMonth = new Date(regYear, regMonth, 0).getDate();
      const defaultDates: string[] = [];
      for (let i = 1; i <= daysInMonth; i++) {
        const date = new Date(regYear, regMonth - 1, i);
        const dayOfWeek = date.getDay(); 
        if (dayOfWeek === 2 || dayOfWeek === 4 || dayOfWeek === 6) {
          const yyyy = date.getFullYear();
          const mm = String(date.getMonth() + 1).padStart(2, '0');
          const dd = String(date.getDate()).padStart(2, '0');
          defaultDates.push(`${yyyy}-${mm}-${dd}`);
        }
      }
      setRegDates(defaultDates);
    }
  }, [regYear, regMonth, adminTab]);

  const fetchEvents = async () => {
    const { data } = await adminRequest<{ data: ClubEvent[] }>("/api/admin/events");
    if (data) {
      const formattedEvents: AdminCalendarEvent[] = data.map(ev => ({
        ...ev, 
        start: ev.start_at, 
        end: ev.end_at ?? undefined,
        id: ev.id,
        color: eventColor(ev.type)
      }));
      setEvents(formattedEvents);
    }
  };

  const fetchMembers = async () => {
    const { data } = await adminRequest<{ data: ClubMember[] }>("/api/admin/members");
    if (data) setMembers(data);
  };

  const fetchSiteSettings = async () => {
    try {
      const { settings } = await adminRequest<{ settings: AdminSiteSettings }>("/api/admin/settings");
      if (settings) setSiteSettings(settings);
    } catch (error) {
      console.error("사이트 설정을 불러오지 못했습니다.", error);
      showToast("사이트 설정을 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.", "error");
    } finally {
      setIsSettingsLoading(false);
    }
  };

  const fetchApplicants = async (eventId: string) => {
    await roster.load(eventId, async (id) => {
      const { data } = await adminRequest<{ data: ClubApplication[] }>(`/api/admin/events/${encodeURIComponent(id)}/applications`);
      return data;
    });
  };

  const handleEventClickForEdit = (info: EventClickArg) => {
    const ev = info.event;
    const eventProps = ev.extendedProps as Partial<ClubEvent>;
    setEditEventId(ev.id);
    setEditTitle(ev.title);
    setEditLocation(eventProps.location || "");
    setEditCapacity(eventProps.max_capacity || 50);
    setEditCountAttendance(eventProps.is_attendance_counted ?? true);
    setEditExecs(eventProps.participating_execs ?? []);
    setEditAllowGuests(eventProps.allow_guests ?? true);
    setEditEventType(eventProps.type ?? "normal");
    setIsEditModalOpen(true);
  };

  const handleUpdateEvent = async () => {
    try {
      const update = editEventType === "lightning"
        ? { location: editLocation }
        : {
            title: editTitle,
            location: editLocation,
            max_capacity: editCapacity,
            participating_execs: editExecs,
            allow_guests: editAllowGuests,
            ...(editEventType === "normal" || editEventType === "lesson" ? { is_attendance_counted: editCountAttendance } : {}),
          };
      const { data } = await adminRequest<{ data: ClubEvent }>(`/api/admin/events/${editEventId}`, { method: "PATCH", body: JSON.stringify(update) });
      setEvents((previous) => previous.map((event) => event.id === data.id ? toCalendarEvent(data) : event));
      showToast("일정 정보가 성공적으로 수정되었습니다! ✅", "success"); setIsEditModalOpen(false);
    } catch (error) { showToast("수정 중 오류가 발생했습니다: " + (error as Error).message, "error"); }
  };

  const handleDeleteEvent = async () => {
    if (!await askForConfirmation("정말 이 일정을 삭제하시겠습니까?\n신청자 명단도 함께 모두 삭제됩니다.", "삭제")) return;
    try {
      await adminRequest(`/api/admin/events/${editEventId}`, { method: "DELETE" });
      setEvents((previous) => previous.filter((event) => event.id !== editEventId));
      showToast("일정이 삭제되었습니다. 🗑️", "success"); setIsEditModalOpen(false);
    } catch (error) { showToast("삭제 중 오류가 발생했습니다: " + (error as Error).message, "error"); }
  };

  const handleAddMembers = async () => {
    if (!bulkMemberNames.trim()) return showToast("이름을 입력해주세요.", "error");
    const namesArray = bulkMemberNames.split("\n").map(name => name.trim()).filter(name => name !== "");
    if (namesArray.length === 0) return showToast("유효한 이름이 없습니다.", "error");
    const payload = namesArray.map(name => ({ name: name, user_type: newMemberType }));
    try {
      const { data } = await adminRequest<{ data: ClubMember[] }>("/api/admin/members", { method: "POST", body: JSON.stringify({ members: payload }) });
      setMembers((previous) => [...previous, ...data].sort((a, b) => a.name.localeCompare(b.name)));
      setBulkMemberNames(""); showToast(`${namesArray.length}명 추가 완료!`, "success");
    } catch (error) { showToast("오류: " + (error as Error).message, "error"); }
  };

  const handleDeleteMember = async (id: string) => {
    if (!await askForConfirmation("정말 이 회원을 삭제하시겠습니까?", "삭제")) return;
    try { await adminRequest(`/api/admin/members/${id}`, { method: "DELETE" }); setMembers((previous) => previous.filter((member) => member.id !== id)); showToast("명단에서 삭제했습니다.", "success"); }
    catch (error) { showToast("삭제 오류: " + (error as Error).message, "error"); }
  };

  const handleAddExecutive = async () => {
    if (!newExecName.trim()) return showToast("임명할 부원의 이름을 입력해주세요.", "error");
    const searchName = newExecName.replace(/\s/g, '').toLowerCase();
    const matchedMember = clubMembers.find(m => m.name.replace(/\s/g, '').toLowerCase() === searchName);
    if (!matchedMember) return showToast("입력하신 이름이 부원 명단에 없습니다.", "error");
    if (['회장', '부회장', '임원진'].includes(matchedMember.user_type)) return showToast(`이미 [${matchedMember.user_type}] 직책을 가지고 있는 부원입니다!`, "info");

    try {
      const { data } = await adminRequest<{ data: ClubMember }>(`/api/admin/members/${matchedMember.id}`, { method: "PATCH", body: JSON.stringify({ user_type: newExecRole }) });
      setMembers((previous) => previous.map((member) => member.id === data.id ? data : member));
      setNewExecName(""); setNewExecRole("임원진"); showToast(`${matchedMember.name} 님이 ${newExecRole}(으)로 임명되었습니다! 🎉`, "success");
    } catch (error) { showToast("오류: " + (error as Error).message, "error"); }
  };

  const handleDeleteExecutive = async (id: string, name: string) => {
    if (!await askForConfirmation(`${name} 님을 임원진에서 해임하고 일반 부원으로 되돌리시겠습니까?`, "해임")) return;
    try { const { data } = await adminRequest<{ data: ClubMember }>(`/api/admin/members/${id}`, { method: "PATCH", body: JSON.stringify({ user_type: "member" }) }); setMembers((previous) => previous.map((member) => member.id === data.id ? data : member)); showToast("임원진 권한을 해제했습니다.", "success"); }
    catch (error) { showToast("오류: " + (error as Error).message, "error"); }
  };

  const handleSaveSiteSettings = async () => {
    const changesAdminPassword = Boolean(newAdminPassword || newAdminPasswordConfirmation);
    const changesGuestPassword = Boolean(newGuestPassword || newGuestPasswordConfirmation);
    if (changesAdminPassword && newAdminPassword !== newAdminPasswordConfirmation) {
      showToast("임원진 비밀번호 확인이 일치하지 않습니다.", "error");
      return;
    }
    if (changesGuestPassword && newGuestPassword !== newGuestPasswordConfirmation) {
      showToast("게스트 비밀번호 확인이 일치하지 않습니다.", "error");
      return;
    }
    if ((changesAdminPassword && newAdminPassword.length < 4) || (changesGuestPassword && newGuestPassword.length < 4)) {
      showToast("새 비밀번호는 4자 이상으로 입력해주세요.", "error");
      return;
    }
    if ((changesAdminPassword || changesGuestPassword) && !await askForConfirmation(
      changesAdminPassword
        ? "임원진 비밀번호를 바꾸면 현재 접속 중인 모든 임원진은 새 비밀번호로 다시 로그인해야 합니다. 변경할까요?"
        : "게스트 공용 비밀번호를 변경할까요?",
      "변경",
    )) return;

    const payload: Record<string, string> = {
      bank_name: siteSettings.bankName,
      bank_account: siteSettings.bankAccount,
      account_holder: siteSettings.accountHolder,
    };
    if (changesAdminPassword) payload.admin_password = newAdminPassword;
    if (changesGuestPassword) payload.guest_password = newGuestPassword;

    try {
      setIsSavingSettings(true);
      const result = await adminRequest<{ settings: AdminSiteSettings; adminPasswordChanged: boolean }>("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setSiteSettings(result.settings);
      setNewAdminPassword("");
      setNewAdminPasswordConfirmation("");
      setNewGuestPassword("");
      setNewGuestPasswordConfirmation("");
      showToast(result.adminPasswordChanged ? "설정을 저장했습니다. 새 비밀번호로 다시 로그인해주세요." : "설정을 저장했습니다.", "success");
      if (result.adminPasswordChanged) window.setTimeout(() => {
        router.replace("/admin/login");
        router.refresh();
      }, 1200);
    } catch (error) {
      showToast("설정 저장 중 오류가 발생했습니다: " + (error as Error).message, "error");
    } finally {
      setIsSavingSettings(false);
    }
  };

  const updateAttendanceStatus = async (appId: string, status: string) => {
    if (applicants.find((app) => app.id === appId)?.attendance_status === status) return;
    try { await roster.update(appId, { attendance_status: status }, async () => {
      const { application } = await adminRequest<{ application: ClubApplication }>(`/api/admin/applications/${appId}`, { method: "PATCH", body: JSON.stringify({ attendance_status: status }) });
      return application;
    }); }
    catch (error) { showToast("상태 업데이트 오류: " + (error as Error).message, "error"); }
  };

  const togglePaymentStatus = async (appId: string, currentStatus: boolean) => {
    try { await roster.update(appId, { is_paid: !currentStatus }, async () => {
      const { application } = await adminRequest<{ application: ClubApplication }>(`/api/admin/applications/${appId}`, { method: "PATCH", body: JSON.stringify({ is_paid: !currentStatus }) });
      return application;
    }); }
    catch (error) { showToast("제출 상태 업데이트 오류: " + (error as Error).message, "error"); }
  };

  const handleSaveAppEdit = async () => {
    if (!editAppTarget) return;
    try {
      const patch = { participation_type: editAppTarget.participation_type, lesson_choice: editAppTarget.lesson_choice, afterparty_join: editAppTarget.afterparty_join, level: editAppTarget.level };
      const saved = await roster.update(editAppTarget.id, patch, async () => {
        const { application } = await adminRequest<{ application: ClubApplication }>(`/api/admin/applications/${editAppTarget.id}`, { method: "PATCH", body: JSON.stringify(patch) });
        return application;
      });
      if (!saved) return;
      setIsEditAppModalOpen(false);
      showToast("신청 정보를 수정했습니다.", "success");
    } catch (error) { showToast("수정 오류: " + (error as Error).message, "error"); }
  };

  const handleDeleteApplication = async (appId: string) => {
    if (!await askForConfirmation("이 신청 내역을 삭제하시겠습니까?", "삭제")) return;
    try { if (await roster.remove(appId, () => adminRequest(`/api/admin/applications/${appId}`, { method: "DELETE" }))) showToast("신청 내역을 삭제했습니다.", "success"); }
    catch (error) { showToast("삭제 오류: " + (error as Error).message, "error"); }
  };

  const calculateRanking = useCallback(async () => {
    const isCurrent = rankingRequest.current.begin();
    setIsRankingLoading(true);
    setRankingError(null);
    setMonthlyRanking([]);
    setMonthEventsList([]);
    try {
      const activeMembers = members.filter(m => m.user_type !== 'ob');

      const query = attendanceViewMode === "range" && attendanceDateRange
        ? new URLSearchParams({ start_date: attendanceDateRange.startDate, end_date: attendanceDateRange.endDate })
        : new URLSearchParams({ year: String(currentYear), month: String(currentMonth) });
      const { events: eventsList, applications: apps } = await adminRequest<{ events: AttendanceEvent[]; applications: ClubApplication[] }>(`/api/admin/attendance-report?${query}`);
      if (!isCurrent()) return;
      setMonthEventsList(eventsList);
      const eventIds = eventsList.map(e => e.id);

      if (eventIds.length === 0) { setMonthlyRanking(activeMembers.map(m => ({ ...m, count: 0, attendanceRecord: {} }))); return; }
    
      const ranking = activeMembers.map(m => {
        const memberApps = apps?.filter(a => a.user_name === m.name) || [];
        let count = 0;
        const attendanceRecord: Record<string, string> = {};
        memberApps.forEach(a => {
          const status = a.attendance_status || 'none';
          attendanceRecord[a.event_id] = status;
          if (status === 'present' || status === 'late') count++;
        });
        return { ...m, count, attendanceRecord };
      });
      ranking.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      setMonthlyRanking(ranking);
    } catch (error) {
      if (isCurrent()) setRankingError(error instanceof Error ? error.message : "출석부를 불러오지 못했습니다.");
    } finally {
      if (isCurrent()) setIsRankingLoading(false);
    }
  }, [attendanceDateRange, attendanceViewMode, currentMonth, currentYear, members]);

  const moveCurrentMonth = (direction: -1 | 1) => {
    setAttendanceViewMode("month");
    setAttendanceDateRange(null);
    const nextDate = new Date(currentYear, currentMonth - 1 + direction, 1);
    setCurrentYear(nextDate.getFullYear());
    setCurrentMonth(nextDate.getMonth() + 1);
  };

  const applyCustomAttendanceRange = () => {
    if (!attendanceStartDate || !attendanceEndDate || attendanceStartDate > attendanceEndDate) {
      showToast("조회 시작일과 종료일을 확인해주세요.", "error");
      return;
    }
    setAttendanceViewMode("range");
    setAttendanceDateRange({ startDate: attendanceStartDate, endDate: attendanceEndDate });
  };

  const selectAttendanceViewMode = (mode: "month" | "range") => {
    setAttendanceViewMode(mode);
    if (mode === "month") {
      setAttendanceDateRange(null);
      return;
    }
    setAttendanceDateRange({ startDate: attendanceStartDate, endDate: attendanceEndDate });
  };

  const toggleRegDate = (dateStr: string) => {
    setRegDates(prev => prev.includes(dateStr) ? prev.filter(d => d !== dateStr) : [...prev, dateStr]);
  };

  const handleBulkRegister = async () => {
    if (regDates.length === 0) return showToast("선택된 날짜가 없습니다.", "error");
    if (!await askForConfirmation(`총 ${regDates.length}개의 정기운동을 등록하시겠습니까?\n기본 시간: 19:00 ~ 22:00`, "등록")) return;
    
    const payload = regDates.map(dateStr => {
      const startAt = new Date(`${dateStr}T19:00:00+09:00`).toISOString();
      const endAt = new Date(`${dateStr}T22:00:00+09:00`).toISOString();

      return { 
        title: "정기운동", type: "normal", start_at: startAt, end_at: endAt, 
        location: regLocation, max_capacity: regCapacity, 
        participating_execs: [], allow_registration: true, color: '#3b82f6',
        allow_guests: regAllowGuests 
      }; 
    });
    try {
      const { data } = await adminRequest<{ data: ClubEvent[] }>("/api/admin/events", { method: "POST", body: JSON.stringify({ events: payload }) });
      setEvents((previous) => [...previous, ...data.map(toCalendarEvent)]);
      showToast(`${regDates.length}개 등록 완료!`, "success"); setAdminTab("calendar");
    } catch (error) { showToast("등록 중 오류가 발생했습니다: " + (error as Error).message, "error"); }
  };

  const handleRegisterSpecialEvent = async () => {
    const isLightning = spEventType === "lightning";
    const eventLabel = isLightning ? "번개운동" : "행사";
    const startDateTime = toDateTimeValue(spEventStartDay, spEventStartHour, spEventStartMinute);
    const endDateTime = toDateTimeValue(spEventEndDay, spEventEndHour, spEventEndMinute);
    const registrationStartDateTime = toDateTimeValue(spEventRegistrationStartDay, spEventRegistrationStartHour, spEventRegistrationStartMinute);
    if (!isLightning && !spEventTitle.trim()) return showToast("행사 제목을 입력해주세요.", "error");
    if (!spEventStartDay || !spEventEndDay) return showToast(`${eventLabel}의 시작 날짜와 종료 날짜를 모두 설정해주세요.`, "error");
    if (new Date(endDateTime).getTime() <= new Date(startDateTime).getTime()) return showToast("종료 시간은 시작 시간보다 늦어야 합니다.", "error");
    if (!isLightning && spEventAllowRegistration && !spEventRegistrationStartDay) return showToast("참가 신청을 언제부터 받을지(신청 시작 시간) 설정해주세요.", "error");

    if (!await askForConfirmation(`'${isLightning ? "번개운동" : spEventTitle}' ${eventLabel}을 등록하시겠습니까?`, "등록")) return;

    const startAt = new Date(startDateTime).toISOString();
    const endAt = new Date(endDateTime).toISOString();
    const regStartAt = (!isLightning && spEventAllowRegistration && spEventRegistrationStartDay) ? new Date(registrationStartDateTime).toISOString() : null;
    
    const payload = { 
      title: isLightning ? "번개운동" : spEventTitle,
      type: spEventType,
      start_at: startAt, 
      end_at: endAt,
      location: spEventLocation || "장소 미정", 
      max_capacity: !isLightning && spEventAllowRegistration ? spEventCapacity : 0,
      has_afterparty: !isLightning && spEventAllowRegistration ? spEventAfterparty : false,
      is_attendance_counted: false,
      participating_execs: [],
      allow_registration: !isLightning && spEventAllowRegistration,
      registration_start_at: isLightning ? null : regStartAt,
      color: isLightning ? '#f59e0b' : '#ec4899',
      allow_guests: false
    };
    
    try {
      const { data } = await adminRequest<{ data: ClubEvent[] }>("/api/admin/events", { method: "POST", body: JSON.stringify({ events: [payload] }) });
      setEvents((previous) => [...previous, ...data.map(toCalendarEvent)]);
      showToast(`${eventLabel} 등록 완료! 🎉`, "success");
      setSpEventTitle("");
      setSpEventType("special");
      setSpEventStartDay("");
      setSpEventStartHour("19");
      setSpEventStartMinute("00");
      setSpEventEndDay("");
      setSpEventEndHour("22");
      setSpEventEndMinute("00");
      setSpEventRegistrationStartDay("");
      setSpEventRegistrationStartHour("19");
      setSpEventRegistrationStartMinute("00");
      setSpEventLocation("");
      setSpEventCapacity(50);
      setSpEventAfterparty(false);
      setSpEventAllowRegistration(true);
      setAdminTab("calendar");
    } catch (error) { showToast(`${eventLabel} 등록 중 오류가 발생했습니다: ` + (error as Error).message, "error"); }
  };

  const getCalendarCells = () => {
    const firstDayOfWeek = new Date(regYear, regMonth - 1, 1).getDay(); 
    const daysInMonth = new Date(regYear, regMonth, 0).getDate();
    return [...Array.from({ length: firstDayOfWeek }, () => null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  };

  const getRoleBadge = (role: string) => {
    if (role === '회장') return <span className="text-[10px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-black shadow-sm">회장</span>;
    if (role === '부회장') return <span className="text-[10px] bg-sky-100 text-sky-700 border border-sky-200 px-1.5 py-0.5 rounded font-black">부회장</span>;
    if (role === '임원진') return <span className="text-[10px] bg-slate-500 text-white px-1.5 py-0.5 rounded font-black shadow-sm">임원진</span>;
    if (role === 'ob') return <span className="text-[10px] bg-purple-50 text-purple-600 px-1.5 py-0.5 rounded font-bold uppercase">OB</span>;
    return <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-bold uppercase">부원</span>;
  };

  useEffect(() => {
    if (adminTab === "monthly") void calculateRanking();
    return () => rankingRequest.current.invalidate();
  }, [adminTab, calculateRanking]);

  const currentSelectedEventObj = events.find(e => e.id === selectedEventId);
  const attendanceEvents = events.filter(isAttendanceManagedEvent);
  const rosterEvents = events.filter(event => event.type !== "lightning");
  const selectedAttendanceEvent = currentSelectedEventObj && isAttendanceManagedEvent(currentSelectedEventObj) ? currentSelectedEventObj : null;
  const selectedRosterEvent = currentSelectedEventObj && currentSelectedEventObj.type !== "lightning" ? currentSelectedEventObj : null;
  const selectedAttendanceDateKey = selectedAttendanceEvent && selectedEventDate ? koreaDateInputValue(selectedEventDate) : null;
  const selectedRosterDateKey = selectedRosterEvent && selectedEventDate ? koreaDateInputValue(selectedEventDate) : null;
  const selectEventForAttendance = (info: EventClickArg) => {
    setSelectedEventId(info.event.id);
    setSelectedEventTitle(info.event.title);
    setSelectedEventDate(info.event.start);
    void fetchApplicants(info.event.id);
  };

  const attendanceDisplayList = applicants.filter(app => app.user_type !== 'ob' && app.user_type !== 'guest');
  
  // 🔥 제출 확인 탭에서 사용할 3가지 분류 리스트
  const lateList = applicants.filter(app => app.attendance_status === 'late' && app.user_type !== 'guest');
  const absenceList = applicants.filter(app => app.attendance_status === 'absent' && app.user_type !== 'guest');
  const guestList = applicants.filter(app => app.user_type === 'guest');

  const obGuestList = applicants.filter(app => app.user_type === 'ob' || app.user_type === 'guest');

  return (
    <div className="min-h-screen bg-slate-50 p-2 md:p-8">
      {(isPending("event-write") || isPending("event-create") || isPending("members-write")) && <p className="fixed top-4 left-1/2 -translate-x-1/2 z-[150] rounded-xl bg-slate-900 px-4 py-2 text-sm text-white" role="status">처리 중...</p>}
      <style dangerouslySetInnerHTML={{__html: `
        .fc .fc-toolbar-title { font-size: 1.1rem !important; font-weight: 900; }
        .fc .fc-button { padding: 0.3em 0.6em; font-size: 0.8rem; }
        .fc .attendance-selected-day { background: #eff6ff !important; }
        .fc .attendance-selected-day .fc-daygrid-day-number { color: #2563eb; font-weight: 800; }
        .fc .attendance-selected-event { box-shadow: 0 3px 8px rgba(37, 99, 235, 0.22) !important; filter: saturate(1.2); font-weight: 900 !important; transform: translateY(-1px); position: relative; z-index: 3; }
        @media (max-width: 768px) {
          .fc .fc-event { padding: 1px; margin-bottom: 1px !important; }
          .fc .fc-event-title { font-size: 0.6rem !important; font-weight: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .fc .fc-daygrid-day-number { font-size: 0.7rem !important; padding: 2px; }
          .fc .fc-daygrid-event-harness { margin-top: 1px !important; }
        }
      `}} />

      <div className="max-w-[1400px] mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden min-h-[85vh] flex flex-col relative">
        <div className="bg-slate-900 text-white">
          <div className="p-4 md:p-6 pb-4 flex justify-between items-center">
            <div>
              <h1 className="text-xl md:text-2xl font-black tracking-tight">👑 스누민턴 임원진</h1>
              <p className="text-slate-300 text-xs md:text-sm mt-1">동아리 일정 및 출석 관리</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => router.push('/')} className="px-3 py-2 md:px-5 md:py-2.5 bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl text-xs md:text-sm font-bold transition-colors flex items-center gap-2 border border-slate-700">
                🏠 <span className="hidden md:inline">메인 홈으로</span>
              </button>
            </div>
          </div>
          
          <div className="flex px-4 md:px-6 gap-4 md:gap-6 text-xs md:text-sm font-bold border-t border-slate-700 overflow-x-auto custom-scrollbar">
            <button onClick={() => setAdminTab("daily")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "daily" ? "border-blue-400 text-blue-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>📝 현장 출석 체크</button>
            <button onClick={() => setAdminTab("submission")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "submission" ? "border-indigo-400 text-indigo-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>📋 제출 확인</button>
            <button onClick={() => setAdminTab("calendar")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "calendar" ? "border-amber-400 text-amber-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>📅 일정 관리</button>
            <button onClick={() => setAdminTab("monthly")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "monthly" ? "border-blue-400 text-blue-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>📊 월별 출석부</button>
            <button onClick={() => setAdminTab("members")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "members" ? "border-emerald-400 text-emerald-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>👥 부원 명단</button>
            <button onClick={() => setAdminTab("executives")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "executives" ? "border-rose-400 text-rose-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>👑 임원진 관리</button>
            <button onClick={() => setAdminTab("settings")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "settings" ? "border-slate-200 text-white" : "border-transparent text-slate-400 hover:text-slate-200"}`}>설정</button>
            <button onClick={() => setAdminTab("register")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "register" ? "border-purple-400 text-purple-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>🚀 정기운동 등록</button>
            <button onClick={() => setAdminTab("special")} className={`py-4 border-b-2 whitespace-nowrap transition-all ${adminTab === "special" ? "border-pink-400 text-pink-400" : "border-transparent text-slate-400 hover:text-slate-200"}`}>🎈 행사·번개 등록</button>
          </div>
        </div>

          {(adminTab === "daily" || adminTab === "submission") && rosterState.status === "loading" && <p className="p-3 text-sm text-slate-500" role="status">명단을 불러오는 중...</p>}
          {(adminTab === "daily" || adminTab === "submission") && rosterState.error && <p className="p-3 text-sm text-rose-600" role="alert">{rosterState.error} <button onClick={() => selectedEventId && void fetchApplicants(selectedEventId)} className="underline">다시 시도</button></p>}
        <div className="flex flex-1 flex-col md:flex-row min-h-0 bg-slate-50">
          {adminTab === "daily" && (
            <>
              <div className="w-full md:w-[55%] border-b md:border-b-0 md:border-r border-slate-200 p-3 md:p-6 overflow-y-auto bg-white custom-scrollbar">
                <div className="mb-2 md:mb-4"><h2 className="font-bold text-slate-800 text-sm md:text-base">출석 체크용 캘린더</h2></div>
                <FullCalendar plugins={[dayGridPlugin, interactionPlugin, luxon3Plugin]} initialView="dayGridMonth" events={rosterEvents} timeZone="Asia/Seoul" height="auto" locale="ko" displayEventTime={false} headerToolbar={{ left: 'title', center: '', right: 'prev,next' }} eventClassNames={(arg) => arg.event.id === selectedEventId ? ["attendance-selected-event"] : []} dayCellClassNames={(arg) => selectedRosterDateKey === koreaDateInputValue(arg.date) ? ["attendance-selected-day"] : []} eventClick={selectEventForAttendance} />
              </div>
              <div className="w-full md:w-[45%] p-4 md:p-6 overflow-y-auto custom-scrollbar bg-slate-50/50">
                {!selectedRosterEvent ? (
                  <div className="h-40 md:h-full flex flex-col items-center justify-center text-slate-400"><span className="text-3xl md:text-4xl mb-2 md:mb-4">👆</span><p className="font-medium text-sm">달력에서 일정을 선택해주세요.</p></div>
                ) : (
                  <div>
                    <div className="flex justify-between items-end mb-4 md:mb-6">
                      <div>
                        <span className="text-[10px] md:text-xs font-bold text-blue-500 bg-blue-50 px-2 py-1 rounded mb-1 md:mb-2 inline-block">{selectedEventDate && new Date(selectedEventDate).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</span>
                        <h2 className="text-lg md:text-xl font-black text-slate-900">{selectedEventTitle} {selectedAttendanceEvent ? "출석부" : "신청 명단"}</h2>
                        {!selectedAttendanceEvent && <p className="mt-1 text-xs font-medium text-slate-500">행사는 출석 체크 없이 신청 정보만 확인·수정할 수 있습니다.</p>}
                      </div>
                      <span className="text-xs md:text-sm font-bold text-slate-600 bg-white border border-slate-200 px-2 md:px-3 py-1.5 rounded-xl shadow-sm">{selectedAttendanceEvent ? "출석관리" : "신청자"} {attendanceDisplayList.length}명</span>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm mb-6">
                      {rosterState.status !== "loaded" ? null : attendanceDisplayList.length === 0 ? <div className="p-8 text-center text-slate-400 text-sm">{selectedAttendanceEvent ? "출석 체크할 부원이 없습니다." : "신청자가 없습니다."}</div> : attendanceDisplayList.map((app) => {
                          const status = app.attendance_status || 'none';
                          
                          let partialText = "";
                          if (app.participation_type === 'partial_7_9') partialText = "부분참 (19-21)";
                          if (app.participation_type === 'partial_8_10') partialText = "부분참 (20-22)";

                          if (app.waitlisted) {
                            return (
                              <div key={app.id} className="flex flex-col md:flex-row items-start md:items-center justify-between p-3 md:p-3.5 bg-slate-50 opacity-60">
                                <div className="flex items-center gap-2 md:gap-3 min-w-0 w-full md:w-auto">
                                  <span className="text-[10px] md:text-xs font-black text-slate-400 w-4 md:w-5">-</span>
                                  <span className="font-bold text-slate-500 text-xs md:text-sm truncate line-through">{app.user_name}</span>
                                  <span className="text-[8px] md:text-[10px] bg-slate-200 text-slate-400 px-1 md:px-1.5 py-0.5 rounded uppercase font-bold flex-shrink-0">{app.user_type}</span>
                                  {partialText && <span className="text-[8px] md:text-[10px] bg-slate-200 text-slate-400 border border-slate-300 px-1 md:px-1.5 py-0.5 rounded font-bold flex-shrink-0">{partialText}</span>}
                                  <span className="text-[10px] font-bold text-slate-400 ml-1">(정원 초과)</span>
                                </div>
                                <div className="flex gap-1 md:gap-1.5 mt-2 md:mt-0 w-full md:w-auto justify-end">
                                  <button disabled={rosterState.pending.has(app.id)} onClick={() => { setEditAppTarget(app); setIsEditAppModalOpen(true); }} className="p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-500 rounded-lg transition-colors text-xs md:text-sm flex-shrink-0" title="신청 정보 수정">✏️</button>
                                  <button disabled={rosterState.pending.has(app.id) || isPending(`delete-${app.id}`)} onClick={() => void run(`delete-${app.id}`, () => handleDeleteApplication(app.id))} className="p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500 rounded-lg transition-colors text-xs md:text-sm flex-shrink-0" title="신청 삭제">✕</button>
                                </div>
                              </div>
                            );
                          }
                          
                          const presentClass = status === 'present' ? 'bg-emerald-100 text-emerald-700 border-emerald-300 shadow-inner z-10 font-black' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50';
                          const lateClass = status === 'late' ? 'bg-amber-100 text-amber-700 border-amber-300 shadow-inner z-10 font-black' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50';
                          const absentClass = status === 'absent' ? 'bg-red-100 text-red-700 border-red-300 shadow-inner z-10 font-black' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50';
                          const noneClass = status === 'none' ? 'bg-slate-200 text-slate-700 border-slate-300 shadow-inner z-10 font-black' : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-50';

                          return (
                            <div key={app.id} className="flex flex-col md:flex-row items-start md:items-center justify-between p-3 md:p-3.5 hover:bg-slate-50 transition-colors gap-2 md:gap-0">
                              <div className="flex items-center gap-2 md:gap-3 min-w-0 w-full md:w-auto">
                                <span className="text-[10px] md:text-xs font-black text-slate-400 w-4 md:w-5">{app.queueNumber}</span>
                                <span className="font-bold text-slate-800 text-xs md:text-sm truncate">{app.user_name}</span>
                                <span className="text-[8px] md:text-[10px] bg-slate-100 text-slate-500 px-1 md:px-1.5 py-0.5 rounded uppercase font-bold flex-shrink-0">{app.user_type}</span>
                                {partialText && <span className="text-[8px] md:text-[10px] bg-amber-50 text-amber-600 border border-amber-200 px-1 md:px-1.5 py-0.5 rounded font-bold flex-shrink-0">{partialText}</span>}
                              </div>
                              
                              <div className="flex items-center gap-2 md:gap-3 w-full md:w-auto justify-end">
                                {selectedAttendanceEvent && <div className="flex items-center gap-1" aria-busy={rosterState.pending.has(app.id)}>
                                  {rosterState.pending.has(app.id) && <span className="text-[10px] text-slate-500" role="status">저장 중...</span>}
                                  <div className="flex rounded-lg overflow-hidden shadow-sm border border-slate-200">
                                  <button disabled={rosterState.pending.has(app.id)} aria-pressed={status === 'present'} onClick={() => updateAttendanceStatus(app.id, 'present')} className={`px-2 md:px-3 py-1.5 text-[10px] md:text-xs font-bold transition-all border-r ${presentClass}`}>출석</button>
                                  <button disabled={rosterState.pending.has(app.id)} aria-pressed={status === 'late'} onClick={() => updateAttendanceStatus(app.id, 'late')} className={`px-2 md:px-3 py-1.5 text-[10px] md:text-xs font-bold transition-all border-r ${lateClass}`}>지각</button>
                                  <button disabled={rosterState.pending.has(app.id)} aria-pressed={status === 'absent'} onClick={() => updateAttendanceStatus(app.id, 'absent')} className={`px-2 md:px-3 py-1.5 text-[10px] md:text-xs font-bold transition-all border-r ${absentClass}`}>불참</button>
                                  <button disabled={rosterState.pending.has(app.id)} aria-pressed={status === 'none'} onClick={() => updateAttendanceStatus(app.id, 'none')} className={`px-2 md:px-3 py-1.5 text-[10px] md:text-xs font-bold transition-all ${noneClass}`}>대기</button>
                                  </div>
                                </div>}
                                <button disabled={rosterState.pending.has(app.id)} onClick={() => { setEditAppTarget(app); setIsEditAppModalOpen(true); }} className="p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-500 rounded-lg transition-colors text-xs md:text-sm flex-shrink-0 ml-1" title="신청 정보 수정">✏️</button>
                                <button disabled={rosterState.pending.has(app.id) || isPending(`delete-${app.id}`)} onClick={() => void run(`delete-${app.id}`, () => handleDeleteApplication(app.id))} className="p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500 rounded-lg transition-colors text-xs md:text-sm flex-shrink-0" title="신청 삭제">✕</button>
                              </div>
                            </div>
                          );
                        })}
                    </div>

                    {obGuestList.length > 0 && (
                      <div className="mt-8">
                        <h3 className="text-sm font-black text-slate-800 mb-3 flex items-center gap-2">
                          <span>🤝 OB & 게스트 신청자</span>
                          <span className="bg-slate-200 text-slate-600 text-[10px] px-2 py-0.5 rounded-full">{obGuestList.length}명</span>
                        </h3>
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                          {obGuestList.map((app) => (
                            <div key={app.id} className="flex flex-col md:flex-row items-start md:items-center justify-between p-3 md:p-3.5 hover:bg-slate-50 transition-colors gap-2 md:gap-0">
                              <div className="flex items-center gap-2 md:gap-3 min-w-0 w-full md:w-auto">
                                <span className="text-[10px] md:text-xs font-black text-slate-400 w-4 md:w-5">-</span>
                                <span className="font-bold text-slate-800 text-xs md:text-sm truncate">{app.user_name}</span>
                                <span className={`text-[8px] md:text-[10px] px-1 md:px-1.5 py-0.5 rounded font-bold flex-shrink-0 ${app.user_type === 'guest' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-blue-50 text-blue-600 border border-blue-200'}`}>
                                  {app.user_type === 'ob' ? 'OB' : '게스트'}
                                </span>
                                {app.phone_number && <span className="text-[10px] font-medium text-slate-500 tracking-wide bg-slate-100 px-1.5 py-0.5 rounded">{app.phone_number}</span>}
                                {app.user_type === 'guest' && app.guest_source && (
                                  <span className="text-[9px] bg-purple-50 text-purple-600 border border-purple-200 px-1.5 py-0.5 rounded font-bold">
                                    경로: {app.guest_source}{app.guest_referrer ? ` (${app.guest_referrer})` : ''}
                                  </span>
                                )}
                                {app.participation_type !== 'full' && <span className="text-[8px] md:text-[10px] bg-amber-50 text-amber-600 border border-amber-200 px-1 md:px-1.5 py-0.5 rounded font-bold flex-shrink-0">{app.participation_type === 'partial_7_9' ? '부분참(19-21)' : '부분참(20-22)'}</span>}
                              </div>
                              <div className="flex gap-1 md:gap-1.5 mt-2 md:mt-0 w-full md:w-auto justify-end">
                                <button disabled={rosterState.pending.has(app.id)} onClick={() => { setEditAppTarget(app); setIsEditAppModalOpen(true); }} className="p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-500 rounded-lg transition-colors text-xs md:text-sm flex-shrink-0" title="신청 정보 수정">✏️</button>
                                <button disabled={rosterState.pending.has(app.id) || isPending(`delete-${app.id}`)} onClick={() => void run(`delete-${app.id}`, () => handleDeleteApplication(app.id))} className="p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500 rounded-lg transition-colors text-xs md:text-sm flex-shrink-0" title="신청 삭제">✕</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* 🔥 '제출 확인' 탭 (지각 인원 / 불참 인원 / 게스트 3가지 분류) */}
          {adminTab === "submission" && (
            <>
              <div className="w-full md:w-[55%] border-b md:border-b-0 md:border-r border-slate-200 p-3 md:p-6 overflow-y-auto bg-white custom-scrollbar">
                <div className="mb-2 md:mb-4"><h2 className="font-bold text-slate-800 text-sm md:text-base">제출 확인용 캘린더</h2></div>
                <FullCalendar plugins={[dayGridPlugin, interactionPlugin, luxon3Plugin]} initialView="dayGridMonth" events={attendanceEvents} timeZone="Asia/Seoul" height="auto" locale="ko" displayEventTime={false} headerToolbar={{ left: 'title', center: '', right: 'prev,next' }} eventClassNames={(arg) => arg.event.id === selectedEventId ? ["attendance-selected-event"] : []} dayCellClassNames={(arg) => selectedAttendanceDateKey === koreaDateInputValue(arg.date) ? ["attendance-selected-day"] : []} eventClick={selectEventForAttendance} />
              </div>
              <div className="w-full md:w-[45%] p-4 md:p-6 overflow-y-auto custom-scrollbar bg-slate-50/50">
                {!selectedAttendanceEvent ? (
                  <div className="h-40 md:h-full flex flex-col items-center justify-center text-slate-400"><span className="text-3xl md:text-4xl mb-2 md:mb-4">👆</span><p className="font-medium text-sm">달력에서 일정을 선택해주세요.</p></div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex justify-between items-end mb-4 border-b border-slate-200 pb-4">
                      <div>
                        <span className="text-[10px] md:text-xs font-bold text-indigo-500 bg-indigo-50 px-2 py-1 rounded mb-1 md:mb-2 inline-block">{selectedEventDate && new Date(selectedEventDate).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}</span>
                        <h2 className="text-lg md:text-xl font-black text-slate-900">{selectedEventTitle} 제출 확인</h2>
                      </div>
                    </div>

                    {/* 1. 지각 인원 (지각콕 제출 확인) */}
                    <div>
                      <h3 className="font-black text-slate-800 mb-3 flex items-center gap-2">
                        <span className="text-lg">⏰</span> <span>지각 인원 (지각콕 제출 확인)</span>
                        <span className="bg-amber-100 text-amber-700 text-[10px] px-2 py-0.5 rounded-full">{lateList.length}명</span>
                      </h3>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                        {rosterState.status !== "loaded" ? null : lateList.length === 0 ? <div className="p-4 text-center text-slate-400 text-xs">지각 인원이 없습니다.</div> : lateList.map(app => (
                          <div key={app.id} className="flex items-center justify-between p-3.5 hover:bg-slate-50 transition-colors">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800 text-sm">{app.user_name}</span>
                              <span className="text-[10px] bg-amber-50 text-amber-600 border border-amber-200 px-1.5 py-0.5 rounded font-bold">지각</span>
                            </div>
                            <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
                              <span className={`text-xs font-bold ${app.is_paid ? 'text-indigo-600' : 'text-slate-400'}`}>{rosterState.pending.has(app.id) ? '저장 중...' : app.is_paid ? '제출 완료' : '미제출'}</span>
                              <input type="checkbox" disabled={rosterState.pending.has(app.id)} aria-busy={rosterState.pending.has(app.id)} checked={app.is_paid || false} onChange={() => togglePaymentStatus(app.id, Boolean(app.is_paid))} className="w-4 h-4 accent-indigo-500 rounded" />
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 2. 불참 인원 (불참비 납부 확인) */}
                    <div>
                      <h3 className="font-black text-slate-800 mb-3 flex items-center gap-2 mt-8">
                        <span className="text-lg">❌</span> <span>불참 인원 (불참비 확인)</span>
                        <span className="bg-red-100 text-red-700 text-[10px] px-2 py-0.5 rounded-full">{absenceList.length}명</span>
                      </h3>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                        {rosterState.status !== "loaded" ? null : absenceList.length === 0 ? <div className="p-4 text-center text-slate-400 text-xs">불참 인원이 없습니다.</div> : absenceList.map(app => (
                          <div key={app.id} className="flex items-center justify-between p-3.5 hover:bg-slate-50 transition-colors">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-800 text-sm">{app.user_name}</span>
                              <span className="text-[10px] bg-red-50 text-red-600 border border-red-200 px-1.5 py-0.5 rounded font-bold">불참</span>
                            </div>
                            <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
                              <span className={`text-xs font-bold ${app.is_paid ? 'text-indigo-600' : 'text-slate-400'}`}>{rosterState.pending.has(app.id) ? '저장 중...' : app.is_paid ? '납부 완료' : '미납'}</span>
                              <input type="checkbox" disabled={rosterState.pending.has(app.id)} aria-busy={rosterState.pending.has(app.id)} checked={app.is_paid || false} onChange={() => togglePaymentStatus(app.id, Boolean(app.is_paid))} className="w-4 h-4 accent-indigo-500 rounded" />
                            </label>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-3 text-center">※ &apos;📝 현장 출석 체크&apos; 탭에서 불참(❌)으로 체크된 부원만 이곳에 표시됩니다.</p>
                    </div>

                    {/* 3. 게스트 (게스트비 및 유입경로 확인) */}
                    <div>
                      <h3 className="font-black text-slate-800 mb-3 flex items-center gap-2 mt-8">
                        <span className="text-lg">💸</span> <span>게스트 (게스트비 및 경로 확인)</span>
                        <span className="bg-emerald-100 text-emerald-700 text-[10px] px-2 py-0.5 rounded-full">{guestList.length}명</span>
                      </h3>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white shadow-sm">
                        {rosterState.status !== "loaded" ? null : guestList.length === 0 ? <div className="p-4 text-center text-slate-400 text-xs">게스트 신청자가 없습니다.</div> : guestList.map(app => (
                          <div key={app.id} className="flex items-center justify-between p-3.5 hover:bg-slate-50 transition-colors">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-800 text-sm">{app.user_name}</span>
                                <span className="text-[10px] bg-emerald-50 text-emerald-600 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">게스트</span>
                                {app.phone_number && <span className="text-[10px] text-slate-500">{app.phone_number}</span>}
                              </div>
                              {app.guest_source && (
                                <span className="text-[10px] text-purple-600 mt-1 font-medium">
                                  경로: {app.guest_source}{app.guest_referrer ? ` (추천: ${app.guest_referrer})` : ''}
                                </span>
                              )}
                            </div>
                            <label className="flex items-center gap-2 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors">
                              <span className={`text-xs font-bold ${app.is_paid ? 'text-indigo-600' : 'text-slate-400'}`}>{app.is_paid ? '입금 완료' : '미납'}</span>
                                <input type="checkbox" disabled={rosterState.pending.has(app.id)} aria-busy={rosterState.pending.has(app.id)} checked={app.is_paid || false} onChange={() => togglePaymentStatus(app.id, Boolean(app.is_paid))} className="w-4 h-4 accent-indigo-500 rounded" />
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>

                  </div>
                )}
              </div>
            </>
          )}

          {adminTab === "calendar" && (
            <div className="w-full p-2 md:p-8 overflow-y-auto">
              <div className="bg-white p-4 md:p-6 rounded-3xl shadow-sm border border-slate-200 w-full max-w-5xl mx-auto">
                <div className="flex justify-between items-end mb-4">
                  <div>
                    <h2 className="text-lg md:text-xl font-black text-slate-800">전체 일정 관리</h2>
                    <p className="text-xs md:text-sm text-slate-500 mt-1">달력에서 일정을 클릭하여 수정/삭제하세요.</p>
                  </div>
                </div>
                <FullCalendar plugins={[dayGridPlugin, interactionPlugin, luxon3Plugin]} initialView="dayGridMonth" events={events} timeZone="Asia/Seoul" height="auto" locale="ko" displayEventTime={false} headerToolbar={{ left: 'title', center: '', right: 'prev,next' }} eventClick={handleEventClickForEdit} />
              </div>
            </div>
          )}

          {adminTab === "monthly" && (
            <div className="w-full p-3 md:p-8 overflow-y-auto bg-slate-50 custom-scrollbar">
              <div className="max-w-full mx-auto">
                <div className="mb-4 md:mb-6 bg-white p-3 md:p-4 rounded-2xl shadow-sm border border-slate-100 space-y-4">
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl max-w-sm mx-auto" role="tablist" aria-label="출석 조회 방식">
                    <button type="button" role="tab" aria-selected={attendanceViewMode === "month"} onClick={() => selectAttendanceViewMode("month")} className={`py-2.5 rounded-lg text-sm font-black transition-colors ${attendanceViewMode === "month" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>월별 조회</button>
                    <button type="button" role="tab" aria-selected={attendanceViewMode === "range"} onClick={() => selectAttendanceViewMode("range")} className={`py-2.5 rounded-lg text-sm font-black transition-colors ${attendanceViewMode === "range" ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>기간별 조회</button>
                  </div>
                  {attendanceViewMode === "month" ? (
                    <div className="flex items-center justify-between">
                      <button onClick={() => moveCurrentMonth(-1)} className="p-1 md:p-2 hover:bg-slate-100 rounded-lg font-bold text-sm md:text-base" title="이전 달 보기">◀</button>
                      <div className="text-center"><h2 className="text-lg md:text-2xl font-black text-slate-800">{currentYear}년 {currentMonth}월 상세 출석부</h2></div>
                      <button onClick={() => moveCurrentMonth(1)} className="p-1 md:p-2 hover:bg-slate-100 rounded-lg font-bold text-sm md:text-base" title="다음 달 보기">▶</button>
                    </div>
                  ) : (
                    <div className="flex flex-col lg:flex-row gap-2 lg:items-end lg:justify-center border-t border-slate-100 pt-4">
                      <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                        <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">시작일<input type="date" value={attendanceStartDate} onChange={(e) => setAttendanceStartDate(e.target.value)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium" aria-label="출석 조회 시작일" /></label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-slate-500">종료일<input type="date" value={attendanceEndDate} onChange={(e) => setAttendanceEndDate(e.target.value)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium" aria-label="출석 조회 종료일" /></label>
                      </div>
                      <button onClick={applyCustomAttendanceRange} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700">기간 조회</button>
                      {attendanceDateRange && <p className="text-xs text-slate-500 lg:self-center">현재: {attendanceDateRange.startDate} ~ {attendanceDateRange.endDate}</p>}
                    </div>
                  )}
                </div>
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-x-auto custom-scrollbar">
                  <table className="w-full text-xs md:text-sm text-center min-w-max border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-500 font-bold border-b border-slate-200">
                        <th className="p-2 md:p-3 sticky left-0 bg-slate-100 z-10 w-8 md:w-16 border-r border-slate-200">순위</th><th className="p-2 md:p-3 sticky left-8 md:left-16 bg-slate-100 z-10 w-16 md:w-24 text-left shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] border-r border-slate-200">이름</th><th className="p-2 md:p-3 w-12 md:w-20 text-blue-600 border-r border-slate-200">총 횟수</th>
                        {monthEventsList.map(ev => (
                          <th key={ev.id} className="p-1.5 md:p-2 min-w-[36px] md:min-w-[50px] border-r border-slate-100 bg-white">
                            <div className="flex flex-col items-center"><span className="text-[8px] md:text-[10px] text-slate-400 font-medium">{ev.type === 'normal' ? '정규' : ev.type === 'lesson' ? '레슨' : ev.type === 'lightning' ? '번개' : '행사'}</span><span className="text-slate-800 font-black">{new Date(ev.start_at).getDate()}일</span></div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlyRanking.map((stat, idx) => (
                        <tr key={stat.id} className="hover:bg-slate-50 transition-colors bg-white">
                          <td className="p-2 md:p-3 text-slate-400 font-bold sticky left-0 bg-white/95 backdrop-blur-sm z-10 border-r border-slate-50">{idx + 1}</td><td className="p-2 md:p-3 text-left font-bold text-slate-800 sticky left-8 md:left-16 bg-white/95 backdrop-blur-sm z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] border-r border-slate-50 truncate max-w-[4rem] md:max-w-none">{stat.name}</td><td className="p-2 md:p-3 font-black text-blue-600 bg-blue-50/30 border-r border-slate-50">{stat.count}</td>
                          {monthEventsList.map(ev => {
                            const status = stat.attendanceRecord[ev.id];
                            return <td key={ev.id} className="p-1.5 md:p-3 border-r border-slate-50 text-sm md:text-base">{status === 'present' ? "🟢" : status === 'late' ? "🔺" : status === 'absent' ? <span className="text-red-400 font-bold text-[10px] md:text-xs">❌</span> : <span className="text-slate-200 font-light text-[10px] md:text-xs">-</span>}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {isRankingLoading && <p className="p-4 text-sm text-slate-500" role="status">출석부를 불러오는 중...</p>}
                  {rankingError && <p className="p-4 text-sm text-rose-600" role="alert">{rankingError} <button className="underline" onClick={() => void calculateRanking()}>다시 시도</button></p>}
                  {!isRankingLoading && !rankingError && monthlyRanking.length === 0 && <div className="p-8 text-center text-slate-400 text-sm">등록된 부원 명단이 없습니다.</div>}
                </div>
              </div>
            </div>
          )}

          {adminTab === "members" && (
            <div className="w-full p-4 md:p-10 overflow-y-auto bg-slate-50 custom-scrollbar">
              <div className="max-w-3xl mx-auto">
                <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-100 mb-6 flex flex-col gap-3">
                  <h3 className="font-black text-slate-800 text-base md:text-lg">새 회원 일괄 추가</h3>
                  <textarea value={bulkMemberNames} onChange={(e) => setBulkMemberNames(e.target.value)} placeholder="엑셀 복붙..." className="w-full px-4 py-3 border-2 border-slate-100 rounded-xl outline-none text-sm" />
                  <div className="flex gap-2 justify-end items-center mt-2">
                    <select value={newMemberType} onChange={(e) => setNewMemberType(e.target.value as "member" | "ob")} className="px-3 py-2 border rounded-xl text-sm font-bold" aria-label="등록할 회원 역할">
                      <option value="member">부원</option>
                      <option value="ob">OB</option>
                    </select>
                    <button disabled={isMembersLoading || isPending("members-write")} onClick={() => void run("members-write", handleAddMembers)} className="px-4 py-2 bg-emerald-500 text-white font-black rounded-xl hover:bg-emerald-600 text-sm">등록</button>
                  </div>
                </div>
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                  <div className="p-4 bg-slate-100 font-bold text-slate-600 text-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2" role="tablist" aria-label="회원 명단 분류">
                      <button type="button" role="tab" aria-selected={memberDirectoryTab === "member"} onClick={() => setMemberDirectoryTab("member")} className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${memberDirectoryTab === "member" ? "bg-emerald-600 text-white" : "bg-white text-slate-500 hover:bg-slate-200"}`}>부원 ({clubMembers.length})</button>
                      <button type="button" role="tab" aria-selected={memberDirectoryTab === "ob"} onClick={() => setMemberDirectoryTab("ob")} className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${memberDirectoryTab === "ob" ? "bg-purple-600 text-white" : "bg-white text-slate-500 hover:bg-slate-200"}`}>OB ({obMembers.length})</button>
                    </div>
                    <span className="text-xs text-slate-400 font-normal">{memberDirectoryTab === "member" ? "※ 임원진은 부원 명단에 뱃지로 함께 표시됩니다." : "※ OB는 정원과 월별 출석 집계에서 제외됩니다."}</span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto custom-scrollbar">
                    {displayedMembers.length === 0 ? <div className="p-8 text-center text-sm text-slate-400">등록된 {memberDirectoryTab === "member" ? "부원" : "OB"}이 없습니다.</div> : displayedMembers.map(m => (
                      <div key={m.id} className="flex justify-between items-center p-3 hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-3"><span className="font-bold text-sm text-slate-800">{m.name}</span>{getRoleBadge(m.user_type)}</div>
                        <button disabled={isMembersLoading || isPending("members-write")} onClick={() => void run("members-write", () => handleDeleteMember(m.id))} className="text-xs text-red-400 hover:text-red-600 px-2 py-1 transition-colors">삭제</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {adminTab === "executives" && (
            <div className="w-full p-4 md:p-10 overflow-y-auto bg-slate-50 custom-scrollbar">
              <div className="max-w-3xl mx-auto">
                <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-100 mb-6 flex flex-col gap-3">
                  <h3 className="font-black text-slate-800 text-base md:text-lg">새 임원진 임명</h3>
                  <p className="text-xs text-slate-500">전체 부원 명단에 있는 사람만 임원진으로 임명할 수 있습니다.</p>
                  <div className="flex flex-col md:flex-row gap-3 mt-1">
                    <input type="text" value={newExecName} onChange={(e) => setNewExecName(e.target.value)} placeholder="" className="flex-1 px-4 py-3 border-2 border-slate-100 rounded-xl outline-none focus:border-rose-400 text-sm font-bold bg-white" onKeyDown={e => e.key === 'Enter' && handleAddExecutive()} />
                    <div className="flex gap-2">
                      <select value={newExecRole} onChange={(e) => setNewExecRole(e.target.value)} className="w-full md:w-auto px-4 py-3 border-2 border-slate-100 focus:border-rose-400 rounded-xl text-sm font-bold outline-none bg-white">
                        <option value="회장">회장</option><option value="부회장">부회장</option><option value="임원진">일반 임원진</option>
                      </select>
                      <button disabled={isMembersLoading || isPending("members-write")} onClick={() => void run("members-write", handleAddExecutive)} className="w-full md:w-24 px-4 py-3 bg-rose-500 text-white font-black rounded-xl hover:bg-rose-600 text-sm shadow-sm transition-colors whitespace-nowrap">임명하기</button>
                    </div>
                  </div>
                </div>
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                  <div className="p-4 bg-slate-100 font-bold text-slate-600 text-sm flex justify-between items-center"><span>현재 학기 임원진 명단</span><span className="text-xs text-slate-400 font-medium">총 {executives.length}명</span></div>
                  <div className="divide-y divide-slate-100 max-h-[400px] overflow-y-auto custom-scrollbar">
                    {executives.length === 0 ? <div className="p-8 text-center text-slate-400 text-sm">임명된 임원진이 없습니다.</div> : executives.map((exec) => (
                        <div key={exec.id} className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
                          <div className="flex items-center gap-3"><span className="font-bold text-slate-800 text-base">{exec.name}</span>{getRoleBadge(exec.user_type)}</div>
                          <button disabled={isMembersLoading || isPending("members-write")} onClick={() => void run("members-write", () => handleDeleteExecutive(exec.id, exec.name))} className="text-xs text-slate-400 hover:text-red-500 px-3 py-1.5 hover:bg-red-50 rounded-lg transition-colors font-bold border border-slate-200 hover:border-red-200 bg-white">해임</button>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {adminTab === "settings" && (
            <div className="w-full p-4 md:p-10 overflow-y-auto bg-slate-50 custom-scrollbar">
              <div className="max-w-2xl mx-auto space-y-6">
                <div className="bg-white p-5 md:p-7 rounded-2xl shadow-sm border border-slate-100">
                  <h2 className="font-black text-lg md:text-xl text-slate-800">사이트 설정</h2>
                  <p className="mt-1 text-sm text-slate-500">게스트비 안내 계좌와 공용 비밀번호를 관리합니다.</p>
                </div>

                <section className="bg-white p-5 md:p-7 rounded-2xl shadow-sm border border-slate-100">
                  <h3 className="font-black text-base text-slate-800">게스트비 안내 계좌</h3>
                  <p className="mt-1 text-xs text-slate-500">게스트 신청 시 표시되고, 계좌번호를 누르면 복사됩니다.</p>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-bold text-slate-700">은행명
                      <input value={siteSettings.bankName} onChange={(event) => setSiteSettings((current) => ({ ...current, bankName: event.target.value }))} maxLength={40} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-500" />
                    </label>
                    <label className="block text-sm font-bold text-slate-700">예금주
                      <input value={siteSettings.accountHolder} onChange={(event) => setSiteSettings((current) => ({ ...current, accountHolder: event.target.value }))} maxLength={40} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-500" />
                    </label>
                    <label className="block text-sm font-bold text-slate-700 sm:col-span-2">계좌번호
                      <input value={siteSettings.bankAccount} onChange={(event) => setSiteSettings((current) => ({ ...current, bankAccount: event.target.value }))} inputMode="numeric" maxLength={30} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-slate-500" />
                    </label>
                  </div>
                </section>

                <section className="bg-white p-5 md:p-7 rounded-2xl shadow-sm border border-slate-100">
                  <h3 className="font-black text-base text-slate-800">공용 비밀번호</h3>
                  <p className="mt-1 text-xs text-slate-500">현재 비밀번호는 표시되지 않습니다. 비워 두면 기존 비밀번호를 유지합니다.</p>
                  <div className="mt-5 space-y-6">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <div className="flex items-center justify-between gap-3"><h4 className="font-bold text-sm text-slate-800">임원진 페이지 비밀번호</h4>{siteSettings.adminPasswordManagedHere && <span className="text-xs font-bold text-emerald-600">사이트 설정으로 관리 중</span>}</div>
                      <p className="mt-1 text-xs text-slate-500">변경하면 현재 접속 중인 모든 임원진이 새 비밀번호로 다시 로그인해야 합니다.</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <input type="password" autoComplete="new-password" value={newAdminPassword} onChange={(event) => setNewAdminPassword(event.target.value)} placeholder="새 비밀번호 (4자 이상)" maxLength={200} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-slate-500" />
                        <input type="password" autoComplete="new-password" value={newAdminPasswordConfirmation} onChange={(event) => setNewAdminPasswordConfirmation(event.target.value)} placeholder="새 비밀번호 확인" maxLength={200} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-slate-500" />
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <div className="flex items-center justify-between gap-3"><h4 className="font-bold text-sm text-slate-800">게스트 공용 비밀번호</h4>{siteSettings.guestPasswordManagedHere && <span className="text-xs font-bold text-emerald-600">사이트 설정으로 관리 중</span>}</div>
                      <p className="mt-1 text-xs text-slate-500">게스트가 운동 신청할 때 입력하는 공용 비밀번호입니다.</p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <input type="password" autoComplete="new-password" value={newGuestPassword} onChange={(event) => setNewGuestPassword(event.target.value)} placeholder="새 비밀번호 (4자 이상)" maxLength={200} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-slate-500" />
                        <input type="password" autoComplete="new-password" value={newGuestPasswordConfirmation} onChange={(event) => setNewGuestPasswordConfirmation(event.target.value)} placeholder="새 비밀번호 확인" maxLength={200} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-slate-500" />
                      </div>
                    </div>
                  </div>
                </section>

                <button type="button" onClick={() => void run("settings-write", handleSaveSiteSettings)} disabled={isSettingsLoading || isSavingSettings || isPending("settings-write")} className="w-full rounded-xl bg-slate-900 px-5 py-4 text-sm font-black text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
                  {isSettingsLoading ? "설정을 불러오는 중..." : isSavingSettings ? "저장 중..." : "설정 저장"}
                </button>
              </div>
            </div>
          )}

          {adminTab === "register" && (
            <div className="w-full p-4 md:p-8 overflow-y-auto bg-slate-50 flex flex-col md:flex-row gap-6 md:gap-8">
              <div className="flex-1 bg-white p-4 md:p-6 rounded-3xl shadow-sm border border-slate-200">
                <div className="flex items-center justify-between mb-4 md:mb-8">
                  <button onClick={() => { if (regMonth === 1) { setRegYear(y => y - 1); setRegMonth(12); } else { setRegMonth(m => m - 1); } }} className="p-2 hover:bg-slate-100 rounded-lg font-bold">◀</button>
                  <h2 className="text-lg md:text-2xl font-black text-slate-800 tracking-tight">{regYear}년 {regMonth}월 등록</h2>
                  <button onClick={() => { if (regMonth === 12) { setRegYear(y => y + 1); setRegMonth(1); } else { setRegMonth(m => m + 1); } }} className="p-2 hover:bg-slate-100 rounded-lg font-bold">▶</button>
                </div>
                <div className="grid grid-cols-7 gap-1 md:gap-2 text-center mb-2">
                  <div className="font-bold text-red-400 text-xs md:text-sm">일</div><div className="font-bold text-slate-400 text-xs md:text-sm">월</div><div className="font-bold text-blue-600 text-xs md:text-sm">화</div><div className="font-bold text-slate-400 text-xs md:text-sm">수</div><div className="font-bold text-blue-600 text-xs md:text-sm">목</div><div className="font-bold text-slate-400 text-xs md:text-sm">금</div><div className="font-bold text-blue-600 text-xs md:text-sm">토</div>
                </div>
                <div className="grid grid-cols-7 gap-1 md:gap-2">
                  {getCalendarCells().map((day, idx) => {
                    if (!day) return <div key={`blank-${idx}`} className="p-2 md:p-4"></div>;
                    const dateStr = `${regYear}-${String(regMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const isSelected = regDates.includes(dateStr);
                    return (
                      <button key={dateStr} onClick={() => toggleRegDate(dateStr)} className={`aspect-square flex flex-col items-center justify-center rounded-xl md:rounded-2xl text-base md:text-lg font-bold transition-all border-2 ${isSelected ? 'bg-purple-50 border-purple-500 text-purple-700 shadow-sm' : 'bg-white border-slate-100 text-slate-600 hover:border-purple-200'}`}>
                        {day}
                        {isSelected && <span className="hidden md:inline-block text-[10px] mt-1 bg-purple-500 text-white px-2 py-0.5 rounded-full">등록</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="w-full md:w-80 flex flex-col gap-4 md:gap-6">
                <div className="bg-white p-5 md:p-6 rounded-3xl shadow-sm border border-slate-200">
                  <h3 className="font-black text-base md:text-lg text-slate-800 mb-4 md:mb-6">⚙️ 공통 설정</h3>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1.5">📍 장소</label>
                      <input type="text" value={regLocation} onChange={(e) => setRegLocation(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-purple-400 font-bold text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1.5">👥 정원 (명)</label>
                      <input type="number" value={regCapacity} onChange={(e) => setRegCapacity(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-purple-400 font-bold text-sm" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-4 p-3 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer" onClick={() => setRegAllowGuests(!regAllowGuests)}>
                    <div className="font-bold text-sm text-slate-800">게스트 신청 허용</div>
                    <div className={`w-10 h-5 rounded-full transition-colors relative flex-shrink-0 ${regAllowGuests ? 'bg-emerald-400' : 'bg-slate-300'}`}>
                      <div className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-all ${regAllowGuests ? 'left-6' : 'left-1'}`} />
                    </div>
                  </div>
                </div>
                <div className="bg-slate-900 p-5 md:p-6 rounded-3xl shadow-xl text-white flex flex-col justify-center items-center text-center">
                  <span className="text-slate-400 text-xs md:text-sm font-bold mb-1 md:mb-2">선택된 날짜</span>
                  <div className="text-3xl md:text-4xl font-black mb-4 md:mb-6 text-purple-400">{regDates.length}일</div>
                  <button onClick={() => void run("event-create", handleBulkRegister)} disabled={isEventsLoading || regDates.length === 0 || isPending("event-create")} className="w-full py-3.5 md:py-4 bg-purple-500 text-white font-black rounded-xl hover:bg-purple-600 transition-colors disabled:opacity-50 shadow-lg shadow-purple-500/30 text-sm md:text-base">일괄 등록하기 🚀</button>
                </div>
              </div>
            </div>
          )}

          {adminTab === "special" && (
            <div className="w-full p-4 md:p-8 overflow-y-auto bg-slate-50 flex justify-center items-start">
              <div className="w-full max-w-2xl bg-white p-6 md:p-10 rounded-3xl shadow-sm border border-slate-200">
                <h2 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight mb-8 flex items-center gap-2">
                  <span className="text-2xl">🎈</span> 행사·번개운동 등록
                </h2>

                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                    <button type="button" onClick={() => setSpEventType("special")} className={`py-3 rounded-lg text-sm font-black transition-colors ${spEventType === "special" ? "bg-white text-pink-600 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>🎈 행사</button>
                    <button type="button" onClick={() => setSpEventType("lightning")} className={`py-3 rounded-lg text-sm font-black transition-colors ${spEventType === "lightning" ? "bg-white text-amber-600 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>⚡ 번개운동</button>
                  </div>

                  {spEventType === "special" && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-2">📝 행사 제목</label>
                    <input type="text" value={spEventTitle} onChange={(e) => setSpEventTitle(e.target.value)} placeholder="" className="w-full px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-pink-400 font-bold text-sm transition-colors" />
                  </div>
                  )}
                  {spEventType === "lightning" && <p className="rounded-xl bg-amber-50 border border-amber-100 p-4 text-sm text-amber-800 font-medium">번개운동은 시간과 장소만 등록하며, 정원·참가 신청·출석 관리는 사용하지 않습니다.</p>}

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <HalfHourDateTimePicker label="⏰ 시작 날짜 및 시간" date={spEventStartDay} hour={spEventStartHour} minute={spEventStartMinute} onDateChange={setSpEventStartDay} onHourChange={setSpEventStartHour} onMinuteChange={setSpEventStartMinute} />
                    <HalfHourDateTimePicker label="⏰ 종료 날짜 및 시간" date={spEventEndDay} hour={spEventEndHour} minute={spEventEndMinute} onDateChange={setSpEventEndDay} onHourChange={setSpEventEndHour} onMinuteChange={setSpEventEndMinute} />
                  </div>
                  <p className="-mt-3 text-[11px] text-slate-400">분은 00분 또는 30분만 선택할 수 있습니다.</p>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-2">📍 장소 (선택)</label>
                    <input type="text" value={spEventLocation} onChange={(e) => setSpEventLocation(e.target.value)} placeholder="" className="w-full px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-pink-400 font-bold text-sm transition-colors" />
                  </div>

                  {spEventType === "special" && <div className="flex items-center justify-between p-5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer mt-4 hover:border-pink-300 transition-colors" onClick={() => setSpEventAllowRegistration(!spEventAllowRegistration)}>
                    <div>
                      <div className="font-bold text-sm text-slate-800">✅ 참가 신청 받기</div>
                      <div className="text-[11px] text-slate-500 mt-1">해제 시 신청을 받지 않고 달력에 단순 공지로만 띄웁니다.</div>
                    </div>
                    <div className={`w-12 h-6 rounded-full transition-colors relative flex-shrink-0 ${spEventAllowRegistration ? 'bg-pink-500' : 'bg-slate-300'}`}>
                      <div className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-all ${spEventAllowRegistration ? 'left-7' : 'left-1'}`} />
                    </div>
                  </div>}

                  {spEventType === "special" && spEventAllowRegistration && (
                    <div className="space-y-6 pt-2">
                      <div>
                        <HalfHourDateTimePicker label="⏰ 참가 신청 시작(오픈) 시간" date={spEventRegistrationStartDay} hour={spEventRegistrationStartHour} minute={spEventRegistrationStartMinute} onDateChange={setSpEventRegistrationStartDay} onHourChange={setSpEventRegistrationStartHour} onMinuteChange={setSpEventRegistrationStartMinute} />
                        <p className="text-[10px] text-slate-400 mt-1">설정한 시간 전에는 부원들이 신청 버튼을 누르지 못합니다.</p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 mb-2">👥 정원 (명)</label>
                          <input type="number" value={spEventCapacity} onChange={(e) => setSpEventCapacity(Number(e.target.value))} className="w-full px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-pink-400 font-bold text-sm transition-colors" />
                        </div>
                        
                        <div className="flex flex-col justify-end">
                          <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer hover:border-pink-300 transition-colors h-[50px]" onClick={() => setSpEventAfterparty(!spEventAfterparty)}>
                            <div className="font-bold text-sm text-slate-800">🍻 뒤풀이 조사 추가</div>
                            <div className={`w-10 h-5 rounded-full transition-colors relative flex-shrink-0 ${spEventAfterparty ? 'bg-pink-500' : 'bg-slate-300'}`}>
                              <div className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-all ${spEventAfterparty ? 'left-6' : 'left-1'}`} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <button disabled={isEventsLoading || isPending("event-create")} onClick={() => void run("event-create", handleRegisterSpecialEvent)} className={`w-full py-4 text-white font-black rounded-xl transition-colors shadow-lg text-sm md:text-base mt-6 ${spEventType === "lightning" ? "bg-amber-500 hover:bg-amber-600 shadow-amber-500/30" : "bg-pink-500 hover:bg-pink-600 shadow-pink-500/30"}`}>
                    {spEventType === "lightning" ? "번개운동 등록하기 ⚡" : "행사 등록하기 🚀"}
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>

        {isEditModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[150] p-4" onClick={() => setIsEditModalOpen(false)}>
            <div className="bg-white p-6 md:p-8 rounded-3xl shadow-2xl w-full max-w-md border border-slate-100 flex flex-col gap-4 md:gap-5 animate-in fade-in zoom-in duration-200" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-center border-b border-slate-100 pb-3 md:pb-4">
                <h3 className="font-black text-lg md:text-xl text-slate-800">⚙️ 일정 상세 설정</h3>
                <button onClick={() => setIsEditModalOpen(false)} className="text-slate-400 hover:text-slate-700 text-2xl leading-none">×</button>
              </div>
              
              {editEventType !== "lightning" && <div><label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">일정 제목 (선택)</label><input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-amber-400 font-bold text-slate-800 text-sm" /></div>}
              <div><label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">📍 장소 변경</label><input type="text" value={editLocation} onChange={(e) => setEditLocation(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-amber-400 font-bold text-slate-800 text-sm" /></div>
              {editEventType !== "lightning" && <div><label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">👥 정원 수정 (명)</label><input type="number" value={editCapacity} onChange={(e) => setEditCapacity(Number(e.target.value))} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-amber-400 font-bold text-slate-800 text-sm" /></div>}

              {editEventType !== "lightning" && <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">👑 참여 임원진 선택 (신청 정원에 미포함)</label>
                {executives.length === 0 ? (
                  <p className="text-xs text-slate-400 ml-1">등록된 임원진이 없습니다.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {executives.map(exec => {
                      const isSelected = editExecs.includes(exec.name);
                      return (
                        <button
                          key={exec.id}
                          onClick={() => setEditExecs(prev => isSelected ? prev.filter(n => n !== exec.name) : [...prev, exec.name])}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${isSelected ? 'bg-amber-100 border-amber-300 text-amber-700 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'}`}
                        >
                          {exec.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>}

              {editEventType !== "lightning" && <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer" onClick={() => setEditAllowGuests(!editAllowGuests)}>
                <div><div className="font-bold text-xs md:text-sm text-slate-800">게스트 신청 허용</div></div>
                <div className={`w-10 md:w-12 h-5 md:h-6 rounded-full transition-colors relative ${editAllowGuests ? 'bg-emerald-400' : 'bg-slate-300'}`}><div className={`w-3.5 h-3.5 md:w-4 md:h-4 bg-white rounded-full absolute top-[3px] md:top-1 transition-all ${editAllowGuests ? 'left-[22px] md:left-7' : 'left-1'}`} /></div>
              </div>}

              {(editEventType === "normal" || editEventType === "lesson") && <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer" onClick={() => setEditCountAttendance(!editCountAttendance)}>
                <div><div className="font-bold text-xs md:text-sm text-slate-800">출석부 통계 반영</div><div className="text-[9px] md:text-[10px] text-slate-500 mt-0.5">이 일정을 월별 출석 횟수에 포함합니다.</div></div>
                <div className={`w-10 md:w-12 h-5 md:h-6 rounded-full transition-colors relative ${editCountAttendance ? 'bg-amber-400' : 'bg-slate-300'}`}><div className={`w-3.5 h-3.5 md:w-4 md:h-4 bg-white rounded-full absolute top-[3px] md:top-1 transition-all ${editCountAttendance ? 'left-[22px] md:left-7' : 'left-1'}`} /></div>
              </div>}
              
              <div className="flex gap-2 md:gap-3 mt-2 md:mt-4">
                <button disabled={isPending("event-write")} onClick={() => void run("event-write", handleDeleteEvent)} className="px-4 py-3 bg-red-50 text-red-500 font-bold text-sm rounded-xl hover:bg-red-100 transition-colors border border-red-100 whitespace-nowrap">🗑️ 삭제</button>
                <button disabled={isPending("event-write")} onClick={() => void run("event-write", handleUpdateEvent)} className="flex-1 py-3 bg-amber-400 text-amber-900 font-black text-sm rounded-xl hover:bg-amber-500 transition-colors shadow-lg shadow-amber-400/30">수정 저장</button>
              </div>
            </div>
          </div>
        )}

        {isEditAppModalOpen && editAppTarget && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[200] p-4" onClick={() => { if (!rosterState.pending.has(editAppTarget.id)) setIsEditAppModalOpen(false); }}>
            <div className="bg-white p-6 md:p-8 rounded-3xl shadow-2xl w-full max-w-sm border border-slate-100 flex flex-col gap-4 md:gap-5 animate-in fade-in zoom-in duration-200" onClick={(e) => e.stopPropagation()}>
              <h3 className="font-black text-lg text-slate-800 border-b border-slate-100 pb-3">
                <span className="text-blue-600">{editAppTarget.user_name}</span> 님의 신청 정보
              </h3>

              {currentSelectedEventObj?.type === 'normal' && (
                 <div>
                   <label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">참여 시간 (정참/부분참)</label>
                   <select 
                     value={editAppTarget.participation_type || 'full'} 
                     onChange={e => setEditAppTarget({...editAppTarget, participation_type: e.target.value})} 
                     className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-400 font-bold text-sm"
                   >
                     <option value="full">정참 (19-22)</option>
                     <option value="partial_7_9">부분참 (19-21)</option>
                     <option value="partial_8_10">부분참 (20-22)</option>
                   </select>
                 </div>
              )}

              {currentSelectedEventObj?.type === 'lesson' && (
                 <div>
                   <label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">레슨 요일 변경</label>
                   <select 
                     value={editAppTarget.lesson_choice || 'tue_thu'} 
                     onChange={e => setEditAppTarget({...editAppTarget, lesson_choice: e.target.value})} 
                     className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-400 font-bold text-sm"
                   >
                     <option value="tue_thu">화/목 레슨</option>
                     <option value="sat">토요 레슨</option>
                   </select>
                 </div>
              )}

              {(currentSelectedEventObj?.ask_level || editAppTarget.level) && (
                 <div>
                   <label className="block text-xs font-bold text-slate-500 mb-1.5 ml-1">실력(레벨)</label>
                   <select
                     value={editAppTarget.level || 'A/B'}
                     onChange={e => setEditAppTarget({...editAppTarget, level: e.target.value})}
                     className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-blue-400 font-bold text-sm"
                   >
                     <option value="A/B">상</option>
                     <option value="C">중</option>
                     <option value="D/초심">하</option>
                   </select>
                 </div>
              )}

              {currentSelectedEventObj?.has_afterparty && (
                 <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200 cursor-pointer mt-2" onClick={() => setEditAppTarget({...editAppTarget, afterparty_join: !editAppTarget.afterparty_join})}>
                    <div className="font-bold text-sm text-slate-800">뒷풀이 참석 여부</div>
                    <div className={`w-12 h-6 rounded-full transition-colors relative ${editAppTarget.afterparty_join ? 'bg-blue-500' : 'bg-slate-300'}`}><div className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-all ${editAppTarget.afterparty_join ? 'left-7' : 'left-1'}`} /></div>
                 </div>
              )}

              <div className="flex gap-2 mt-4">
                 <button disabled={Boolean(editAppTarget && rosterState.pending.has(editAppTarget.id))} onClick={() => setIsEditAppModalOpen(false)} className="flex-1 py-3.5 bg-slate-100 text-slate-500 font-bold text-sm rounded-xl hover:bg-slate-200 transition-colors">취소</button>
                 <button disabled={Boolean(editAppTarget && rosterState.pending.has(editAppTarget.id))} onClick={handleSaveAppEdit} className="flex-1 py-3.5 bg-blue-600 text-white font-bold text-sm rounded-xl hover:bg-blue-700 transition-colors shadow-lg shadow-blue-500/30">{rosterState.pending.has(editAppTarget.id) ? "저장 중..." : "수정 완료"}</button>
              </div>
            </div>
          </div>
        )}

        {feedbackUi}
      </div>
    </div>
  );
}
