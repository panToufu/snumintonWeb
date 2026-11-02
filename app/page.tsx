"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import luxon3Plugin from "@fullcalendar/luxon3";
import { useAppFeedback } from "@/components/AppFeedback";
import { LatestRequest } from "@/lib/async-state";
import { usePendingActions } from "@/lib/use-pending-actions";
import SiteNotice from "@/components/SiteNotice";
import { koreaDateInputValue } from "@/lib/attendance-range";
import { MAX_OB_APPLICATIONS_PER_EVENT } from "@/lib/application-policy";
import type { AttendanceEvent, AttendanceRanking, CalendarEvent, ClubApplication, ClubEvent, ClubMember, ClubPoll, SelectedClubEvent } from "@/lib/club-types";
import { getRegistrationStart } from "@/lib/registration-time";

type PaymentSettings = {
  bankName: string;
  bankAccount: string;
  accountHolder: string;
};

const defaultPaymentSettings: PaymentSettings = {
  bankName: "카카오뱅크",
  bankAccount: "3333335748122",
  accountHolder: "김민성",
};

async function publicRequest<T>(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(body.message ?? "요청을 처리하지 못했습니다.");
  return body;
}

const eventColor = (type: ClubEvent["type"]) => type === "normal" ? "#3b82f6" : type === "lesson" ? "#8b5cf6" : type === "lightning" ? "#f59e0b" : "#ec4899";
const firstDayOfCurrentKoreaMonth = () => `${koreaDateInputValue().slice(0, 7)}-01`;

const dict = {
  ko: {
    ongoing: "📌 일정 및 투표",
    openRegistration: "신청 가능한 행사",
    noOpenRegistration: "현재 신청받고 있는 행사가 없습니다.",
    upcomingEvents: "다가오는 일정",
    activePolls: "진행 중인 투표",
    pastEvents: "지난 일정",
    showPastEvents: "지난 일정 보기",
    hidePastEvents: "지난 일정 접기",
    lesson: "정기 레슨",
    special: "행사",
    lightning: "번개운동",
    date: "일시:",
    applyView: "신청/보기",
    suggestion: "건의함",
    poll: "투표",
    deadline: "마감:",
    enterText: "",
    submit: "제출",
    attend: "참여",
    absent: "불참",
    checkAttendance: "출석 확인",
    attendanceTitle: "상세 출석부",
    attendanceAuthTitle: "🔒 부원 인증",
    attendanceAuthDesc: "출석부를 보려면 성함을 입력해주세요.",
    attendanceAuthPlaceholder: "",
    close: "닫기 Window", 
    noMembers: "등록된 부원이나 일정이 없습니다.",
    rank: "순위",
    name: "이름",
    total: "총 횟수",
    regular: "정규",
    customPeriod: "기간별 조회",
    startDate: "시작일",
    endDate: "종료일",
    viewPeriod: "기간 조회",
    monthView: "월별 조회",
    adminLogin: "👑 임원진 로그인",
    adminDesc: "임원진 전용 페이지입니다. 비밀번호를 입력해주세요.",
    pwPlaceholder: "",
    cancel: "취소",
    enter: "입장",
    infoTab: "정보 및 신청",
    listTab: "신청 현황",
    unspecified: "장소 미지정",
    capacity: "정원",
    persons: "명",
    appName: "신청자 성함",
    namePlaceholder: "",
    memberType: "회원 구분",
    member: "부원",
    ob: "OB",
    obPolicy: `OB는 한 운동에 최대 ${MAX_OB_APPLICATIONS_PER_EVENT}명까지 신청할 수 있습니다.`,
    obFull: "OB 신청 마감",
    obCount: "현재 OB 신청",
    refreshApplicants: "명단 새로고침",
    applicantsUnavailable: "신청 인원을 불러오지 못했습니다. 새로고침해주세요.",
    guest: "게스트",
    guestPw: "게스트 확인용 비밀번호",
    phoneLabel: "연락처 (게스트 필수)",
    phonePlaceholder: "",
    lessonChoice: "레슨 요일 선택",
    tueThu: "화/목 레슨",
    sat: "토요 레슨",
    afterparty: "뒷풀이 참석 여부",
    join: "참석 🍻",
    decline: "불참",
    applyBtn: "신청하기",
    checking: "확인 중...",
    openAt: "오픈",
    waitlist: "대기",
    noApplicants: "아직 신청자가 없습니다.",
    alertName: "성함을 입력해주세요!",
    alertPhone: "게스트는 연락처를 필수로 입력해야 합니다!",
    alertGuestPw: "게스트 공통 비밀번호가 일치하지 않습니다. 임원진에게 문의해주세요!",
    alertWait: "까지 조금만 기다려주세요!",
    alertNotRegistered: "등록되지 않은 이름입니다. 확인해주세요!",
    alertSuccess: "님, 신청이 완료되었습니다! 🏸",
    alertError: "신청 중 오류가 발생했습니다: ",
    alertAdminFail: "비밀번호가 일치하지 않습니다.",
    participatingExecs: "참여 임원진",
    guestPaymentTitle: "💸 게스트비 입금 안내",
    guestPaymentDesc: "게스트비 4,000원을 아래 계좌로 입금해주세요.",
    paymentCompleted: "입금했습니다",
    closed: "마감된 일정입니다", 
    levelAsk: "본인의 실력을 선택해주세요", 
    levelAlert: "실력(레벨)을 선택하셔야 신청이 가능합니다!" 
  },
  en: {
    ongoing: "📌 Events & Polls",
    openRegistration: "Open for Registration",
    noOpenRegistration: "There are no events currently open for registration.",
    upcomingEvents: "Upcoming Events",
    activePolls: "Active Polls",
    pastEvents: "Past Events",
    showPastEvents: "Show Past Events",
    hidePastEvents: "Hide Past Events",
    lesson: "Regular Lesson",
    special: "Event",
    lightning: "Lightning Workout",
    date: "Date:",
    applyView: "Apply / View",
    suggestion: "Suggestion Box",
    poll: "Poll",
    deadline: "Deadline:",
    enterText: "",
    submit: "Submit",
    attend: "Attend",
    absent: "Absent",
    checkAttendance: "Check Attendance",
    attendanceTitle: "Detailed Attendance",
    attendanceAuthTitle: "🔒 Member Verification",
    attendanceAuthDesc: "Please enter your registered name to view the attendance list.",
    attendanceAuthPlaceholder: "",
    close: "Close Window",
    noMembers: "No registered members or events.",
    rank: "Rank",
    name: "Name",
    total: "Total",
    regular: "Regular",
    customPeriod: "Period view",
    startDate: "Start date",
    endDate: "End date",
    viewPeriod: "View period",
    monthView: "Monthly view",
    adminLogin: "👑 Executive Team Login",
    adminDesc: "For the executive team only. Please enter the password.",
    pwPlaceholder: "",
    cancel: "Cancel",
    enter: "Enter",
    infoTab: "Info & Apply",
    listTab: "Applicant List",
    unspecified: "Unspecified",
    capacity: "Capacity",
    persons: "",
    appName: "Applicant Name",
    namePlaceholder: "",
    memberType: "Membership",
    member: "Member",
    ob: "OB",
    obPolicy: `Up to ${MAX_OB_APPLICATIONS_PER_EVENT} OB participants can register per session.`,
    obFull: "OB registration full",
    obCount: "OB registrations",
    refreshApplicants: "Refresh list",
    applicantsUnavailable: "Could not load registrations. Please refresh.",
    guest: "Guest",
    guestPw: "Guest Password",
    phoneLabel: "Phone Number (Required for Guests)",
    phonePlaceholder: "",
    lessonChoice: "Select Lesson Day",
    tueThu: "Tue/Thu Lesson",
    sat: "Sat Lesson",
    afterparty: "Afterparty",
    join: "Join 🍻",
    decline: "Decline",
    applyBtn: "Apply Now",
    checking: "Checking...",
    openAt: "Opens at",
    waitlist: "Waitlist",
    noApplicants: "No applicants yet.",
    alertName: "Please enter your name!",
    alertPhone: "Phone number is required for guests!",
    alertGuestPw: "Incorrect guest password. Please ask a club member!",
    alertWait: "Please wait until it opens!",
    alertNotRegistered: "Name not found in the member list. Please check again!",
    alertSuccess: ", your application is complete! 🏸",
    alertError: "Error occurred during application: ",
    alertAdminFail: "Incorrect password.",
    participatingExecs: "Participating Managers",
    guestPaymentTitle: "💸 Guest Fee Transfer",
    guestPaymentDesc: "Please transfer the 4,000 KRW guest fee to the account below.",
    paymentCompleted: "I have transferred",
    closed: "Event Closed", 
    levelAsk: "Please select your skill level", 
    levelAlert: "Skill level selection is required!" 
  }
};

export default function Home() {
  const [lang, setLang] = useState<"ko" | "en">("ko");
  const t = dict[lang]; 
  const { showToast, feedbackUi } = useAppFeedback();
  const { run, isPending } = usePendingActions();
  const rankingRequest = useRef(new LatestRequest());
  const attendanceAccessRequest = useRef(new LatestRequest());
  const [isRankingLoading, setIsRankingLoading] = useState(false);
  const [rankingError, setRankingError] = useState<string | null>(null);

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [polls, setPolls] = useState<ClubPoll[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<SelectedClubEvent | null>(null);
  const selectedEventId = useRef<string | null>(null);
  const [applicantState, setApplicantState] = useState<{ eventId: string; data: ClubApplication[]; status: "loading" | "loaded" | "error" } | null>(null);
  const applicantRequestId = useRef(0);
  const currentApplicants = applicantState?.eventId === selectedEvent?.id ? applicantState : null;
  const applicants = currentApplicants?.data ?? [];
  const obCount = applicants.filter((application) => application.user_type === "ob").length;
  const obCapacityReached = currentApplicants?.status === "loaded" && obCount >= MAX_OB_APPLICATIONS_PER_EVENT;
  const [activeTab, setActiveTab] = useState<"info" | "list">("info");
  
  const [userName, setUserName] = useState("");
  const [userType, setUserType] = useState<"member" | "ob" | "guest">("member");
  const [guestPw, setGuestPw] = useState("");
  const [phoneNum, setPhoneNum] = useState(""); 
  const [participationType, setParticipationType] = useState("full");
  const [lessonChoice, setLessonChoice] = useState("tue_thu");
  const [afterpartyJoin, setAfterpartyJoin] = useState(false);
  const [userLevel, setUserLevel] = useState(""); 

  const [guestSource, setGuestSource] = useState("인스타");
  const [guestReferrer, setGuestReferrer] = useState("");

  const [isRankingModalOpen, setIsRankingModalOpen] = useState(false);
  const [rankingMonth, setRankingMonth] = useState(new Date().getMonth() + 1);
  const [rankingYear, setRankingYear] = useState(new Date().getFullYear());
  const [monthlyRanking, setMonthlyRanking] = useState<AttendanceRanking[]>([]);
  const [monthEventsList, setMonthEventsList] = useState<AttendanceEvent[]>([]);
  const [attendanceViewMode, setAttendanceViewMode] = useState<"month" | "range">("month");
  const [attendanceDateRange, setAttendanceDateRange] = useState<{ startDate: string; endDate: string } | null>(null);
  const [attendanceStartDate, setAttendanceStartDate] = useState(firstDayOfCurrentKoreaMonth);
  const [attendanceEndDate, setAttendanceEndDate] = useState(koreaDateInputValue);

  const [isAttendanceAuthOpen, setIsAttendanceAuthOpen] = useState(false);
  const [attendanceAuthName, setAttendanceAuthName] = useState("");
  const [isAttendanceAuthenticated, setIsAttendanceAuthenticated] = useState(false);

  const [executives, setExecutives] = useState<ClubMember[]>([]);
  const [isGuestPaymentModalOpen, setIsGuestPaymentModalOpen] = useState(false);
  const [isPastEventsOpen, setIsPastEventsOpen] = useState(false);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(defaultPaymentSettings);

  const [currentTime, setCurrentTime] = useState(new Date());
  const isSubmitting = isPending("application");

  // 🔥 서버 시간 동기화
  const [timeOffset, setTimeOffset] = useState<number>(0);

  const trueCurrentTime = new Date(currentTime.getTime() + timeOffset);

  useEffect(() => {
    if (isModalOpen) {
      const timer = setInterval(() => {
        setCurrentTime(new Date());
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [isModalOpen]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const isAnyModalOpen = isModalOpen || isRankingModalOpen || isAttendanceAuthOpen || isGuestPaymentModalOpen;
    if (isAnyModalOpen) {
      window.history.pushState(null, "", window.location.href);
      const handlePopState = () => {
        selectedEventId.current = null;
        applicantRequestId.current++;
        setIsModalOpen(false);
        setIsRankingModalOpen(false);
        setIsAttendanceAuthOpen(false);
        setIsGuestPaymentModalOpen(false);
      };
      window.addEventListener("popstate", handlePopState);
      return () => window.removeEventListener("popstate", handlePopState);
    }
  }, [isModalOpen, isRankingModalOpen, isAttendanceAuthOpen, isGuestPaymentModalOpen]);

  useEffect(() => {
    const restoreAttendanceAccess = async () => {
      const isCurrent = attendanceAccessRequest.current.begin();
      try {
        const { authorized } = await publicRequest<{ authorized: boolean }>("/api/public/attendance/access");
        if (isCurrent()) setIsAttendanceAuthenticated(authorized);
      } catch {
        if (isCurrent()) setIsAttendanceAuthenticated(false);
      }
    };

    void restoreAttendanceAccess();
    fetchPublicData();
    return () => attendanceAccessRequest.current.invalidate();
  }, []);

  const fetchPublicData = async () => {
    try {
      const data = await publicRequest<{ events: ClubEvent[]; polls: ClubPoll[]; executives: ClubMember[]; paymentSettings: PaymentSettings; serverTime: string }>("/api/public/bootstrap");
      const calendarEvents: CalendarEvent[] = data.events.map(ev => ({
        id: ev.id, 
        title: ev.title, 
        start: ev.start_at, 
        end: ev.end_at ?? undefined,
        color: eventColor(ev.type),
        extendedProps: { ...ev } 
      }));
      setEvents(calendarEvents);
      setPolls(data.polls);
      setExecutives(data.executives);
      setPaymentSettings(data.paymentSettings ?? defaultPaymentSettings);
      setTimeOffset(new Date(data.serverTime).getTime() - Date.now());
    } catch (error) {
      console.error("공개 초기 데이터 조회 실패:", error);
    }
  };

  const fetchApplicants = async (eventId: string) => {
    const requestId = ++applicantRequestId.current;
    setApplicantState((previous) => ({ eventId, data: previous?.eventId === eventId ? previous.data : [], status: "loading" }));
    try {
      const { data } = await publicRequest<{ data: ClubApplication[] }>(`/api/public/applications/${encodeURIComponent(eventId)}`);
      if (requestId === applicantRequestId.current) setApplicantState({ eventId, data, status: "loaded" });
    } catch (error) {
      console.error("신청 명단 조회 실패:", error);
      if (requestId === applicantRequestId.current) setApplicantState({ eventId, data: [], status: "error" });
    }
  };

  const fetchRanking = useCallback(async () => {
    const isCurrent = rankingRequest.current.begin();
    setIsRankingLoading(true);
    setRankingError(null);
    setMonthlyRanking([]);
    setMonthEventsList([]);
    try {
      const query = attendanceViewMode === "range" && attendanceDateRange
        ? new URLSearchParams({ start_date: attendanceDateRange.startDate, end_date: attendanceDateRange.endDate })
        : new URLSearchParams({ year: String(rankingYear), month: String(rankingMonth) });
      const { members, events: eventsList, applications: apps } = await publicRequest<{ members: ClubMember[]; events: AttendanceEvent[]; applications: ClubApplication[] }>(`/api/public/attendance?${query}`);
      if (!isCurrent()) return;
      setMonthEventsList(eventsList);
      const ranking = members.map(m => {
        const memberApps = apps.filter(a => a.user_name === m.name) || [];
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
      if (!isCurrent()) return;
      console.error("출석 데이터 조회 실패:", error);
      setRankingError(error instanceof Error ? error.message : "출석부를 불러오지 못했습니다.");
      setMonthlyRanking([]);
      setMonthEventsList([]);
    } finally {
      if (isCurrent()) setIsRankingLoading(false);
    }
  }, [attendanceDateRange, attendanceViewMode, rankingMonth, rankingYear]);

  const moveRankingMonth = (direction: -1 | 1) => {
    setAttendanceViewMode("month");
    setAttendanceDateRange(null);
    const nextDate = new Date(rankingYear, rankingMonth - 1 + direction, 1);
    setRankingYear(nextDate.getFullYear());
    setRankingMonth(nextDate.getMonth() + 1);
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

  useEffect(() => {
    if (isRankingModalOpen) void fetchRanking();
    return () => rankingRequest.current.invalidate();
  }, [isRankingModalOpen, fetchRanking]);

  // 🔥 [핵심 보완] 마감/오픈 철통 검증
  const getButtonStatus = () => {
    if (!selectedEvent) return { disabled: true, text: t.checking, style: "bg-gray-200 text-gray-500 cursor-not-allowed" };
    
    const now = trueCurrentTime;

    // FullCalendar가 end 값을 누락시킬 경우를 대비해 DB 원본값(end_at) 사용
    const endTimeString = selectedEvent.end || selectedEvent.end_at || selectedEvent.start_at || selectedEvent.start;
    const eventEnd = new Date(endTimeString);
    // 혹시라도 end_at이 아예 안 적혀있다면 시작 시간 기준 3시간 뒤로 임의 마감 처리
    if (!selectedEvent.end && !selectedEvent.end_at) {
      eventEnd.setHours(eventEnd.getHours() + 3);
    }

    // 마감 차단 로직 (서버 시간 기준)
    if (now.getTime() > eventEnd.getTime()) {
      return {
        disabled: true,
        text: t.closed,
        style: "bg-slate-300 text-slate-500 cursor-not-allowed border border-slate-300 shadow-none"
      };
    }

    const openTime = getRegistrationStart(selectedEvent, userType);
    if (!openTime) return { disabled: true, text: t.checking, style: "bg-gray-200 text-gray-500 cursor-not-allowed" };

    if (userType === "ob" && obCapacityReached) {
      return { disabled: true, text: t.obFull, style: "bg-slate-200 text-slate-500 cursor-not-allowed shadow-none" };
    }

    const isOpen = now.getTime() >= openTime.getTime();
    const timeFormatOptions: Intl.DateTimeFormatOptions = { month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", timeZone: "Asia/Seoul" };
    const timeString = openTime.toLocaleString(lang === "ko" ? "ko-KR" : "en-US", timeFormatOptions);
    
    return {
      disabled: !isOpen,
      text: isOpen ? t.applyBtn : `${timeString} ${t.openAt}`,
      style: isOpen ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-500 cursor-not-allowed"
    };
  };

  const status = getButtonStatus();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleApplyClick(); 
  };

  const handleAttendanceAuth = () => run("attendance-auth", async () => {
    if (!attendanceAuthName) return showToast(t.alertName, "error");
    try {
      const { valid } = await publicRequest<{ valid: boolean }>("/api/public/members/verify", {
        method: "POST",
        body: JSON.stringify({ name: attendanceAuthName }),
      });
      if (!valid) return showToast(t.alertNotRegistered, "error");

      attendanceAccessRequest.current.invalidate();
      setIsAttendanceAuthenticated(true);
      setIsAttendanceAuthOpen(false);
      setAttendanceAuthName("");
      setIsRankingModalOpen(true);
    } catch (error) {
      showToast(t.alertError + (error instanceof Error ? error.message : ""), "error");
    }
  });

  const handleApplyClick = () => {
    if (isSubmitting) return; 
    if (!userName) return showToast(t.alertName, "error");
    if (userType === "guest" && !phoneNum.trim()) return showToast(t.alertPhone, "error");
    if (selectedEvent?.ask_level && !userLevel) return showToast(t.levelAlert, "error");
    
    // 상태에 따른 알럿 분기 처리 (마감되었는지, 대기중인지)
    if (status.disabled) {
      if (status.text === t.closed) return showToast(t.closed, "error");
      return showToast(status.text + " " + t.alertWait, "info");
    }

    if (userType === "guest") {
      setIsGuestPaymentModalOpen(true); 
    } else {
      executeApplication(); 
    }
  };

  const executeApplication = () => run("application", async () => {

    try {
      if (!selectedEvent?.id) return;
      const eventId = selectedEvent.id;
      const { application } = await publicRequest<{ application: ClubApplication }>("/api/public/applications", {
        method: "POST",
        body: JSON.stringify({
          event_id: selectedEvent.id,
          user_name: userName,
          user_type: userType,
          guest_password: userType === "guest" ? guestPw : undefined,
          phone_number: userType === "guest" ? phoneNum : undefined,
          participation_type: participationType,
          lesson_choice: lessonChoice,
          afterparty_join: afterpartyJoin,
          level: userLevel,
          guest_source: guestSource,
          guest_referrer: guestReferrer,
        }),
      });

      showToast(`${application.user_name}${t.alertSuccess}`, "success");
      if (selectedEventId.current !== eventId) return;
      // The POST already returned the saved application. Do not wait for a
      // second round trip before showing the new applicant in the list.
      applicantRequestId.current++;
      setApplicantState((previous) => ({ eventId, status: "loaded", data: [
        ...(previous?.eventId === eventId ? previous.data.filter((row) => row.id !== application.id) : []),
        { ...application, event_id: eventId },
      ] }));
      setIsGuestPaymentModalOpen(false);
      setUserName(""); setGuestPw(""); setPhoneNum(""); setParticipationType("full");
      setLessonChoice("tue_thu"); setAfterpartyJoin(false); setUserLevel("");
      setGuestSource("인스타"); setGuestReferrer("");
      setActiveTab("list");
      // If the initial list was unavailable, the POST alone cannot reconstruct
      // the other applicants. Recover the complete list in that case.
      if (currentApplicants?.status !== "loaded") void fetchApplicants(eventId);
    } catch (error) {
      showToast(t.alertError + (error instanceof Error ? error.message : ""), "error");
      if (selectedEvent && selectedEventId.current === selectedEvent.id) void fetchApplicants(selectedEvent.id);
    }
  });

  const resetAndCloseModal = () => {
    selectedEventId.current = null;
    applicantRequestId.current++;
    setSelectedEvent(null);
    setIsModalOpen(false);
    setUserName(""); 
    setGuestPw("");
    setPhoneNum("");
    setUserType("member");
    setUserLevel("");
    setGuestSource("인스타");
    setGuestReferrer("");
  };

  const getEventEndTime = (event: CalendarEvent) => {
    if (event.end) return new Date(event.end).getTime();
    if (event.extendedProps?.end_at) return new Date(event.extendedProps.end_at).getTime();
    return new Date(event.start).getTime() + (3 * 60 * 60 * 1000);
  };
  const sortByStartTime = (first: CalendarEvent, second: CalendarEvent) => new Date(first.start).getTime() - new Date(second.start).getTime();
  const nowTime = trueCurrentTime.getTime();
  const listedEvents = events.filter((event) => event.extendedProps?.type !== "normal");
  const isRegistrationOpen = (event: CalendarEvent) => {
    if (event.extendedProps?.allow_registration === false || nowTime > getEventEndTime(event)) return false;
    const registrationStart = getRegistrationStart(event.extendedProps, "member");
    return Boolean(registrationStart && nowTime >= registrationStart.getTime());
  };
  const openRegistrationEvents = listedEvents.filter(isRegistrationOpen).sort(sortByStartTime);
  const upcomingEvents = listedEvents.filter((event) => !isRegistrationOpen(event) && new Date(event.start).getTime() >= nowTime).sort(sortByStartTime);
  const pastEvents = listedEvents.filter((event) => getEventEndTime(event) < nowTime).sort((first, second) => sortByStartTime(second, first));
  const activePolls = polls.filter((poll) => !poll.deadline || new Date(poll.deadline).getTime() >= nowTime);

  const openEventModal = (event: CalendarEvent) => {
    selectedEventId.current = event.id;
    setSelectedEvent({ ...event.extendedProps, id: event.id, title: event.title, start: event.extendedProps.start_at || event.start, end: event.extendedProps.end_at || event.end || null } as SelectedClubEvent);
    void fetchApplicants(event.id);
    setActiveTab("info");
    setUserType("member");
    setIsModalOpen(true);
  };

  const renderEventCard = (event: CalendarEvent, isPast = false, isFeatured = false) => {
    const canApply = event.extendedProps.allow_registration !== false;
    return (
      <div key={event.id} className={`bg-white p-5 rounded-2xl shadow-sm border flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all ${isPast ? "opacity-60 border-slate-100" : isFeatured ? "border-blue-200 shadow-blue-100 hover:shadow-md" : "border-slate-100 hover:shadow-md"}`}>
        <div>
          <span className={`text-[10px] font-bold px-2 py-1 rounded-md mb-2 inline-block ${event.extendedProps.type === "lesson" ? "bg-blue-100 text-blue-600" : event.extendedProps.type === "lightning" ? "bg-amber-100 text-amber-600" : "bg-pink-100 text-pink-600"}`}>{event.extendedProps.type === "lesson" ? t.lesson : event.extendedProps.type === "lightning" ? t.lightning : t.special}</span>
          <h3 className="font-bold text-slate-900 text-base">{event.title}</h3>
          <p className="text-xs text-slate-500 mt-1">
            {t.date} {new Date(event.start).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { month: "long", day: "numeric", weekday: "short" })} {new Date(event.start).toLocaleTimeString(lang === "ko" ? "ko-KR" : "en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}
            {event.end && ` ~ ${new Date(event.end).toLocaleTimeString(lang === "ko" ? "ko-KR" : "en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}`}
          </p>
        </div>
        <button onClick={() => openEventModal(event)} className={`w-full md:w-auto px-6 py-2.5 font-bold text-sm rounded-xl transition-colors mt-2 md:mt-0 ${isPast ? "bg-slate-100 text-slate-500 hover:bg-slate-200" : canApply ? "bg-slate-900 text-white hover:bg-slate-800" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
          {isPast ? t.closed : canApply ? t.applyView : t.infoTab}
        </button>
      </div>
    );
  };

  return (
    <main className="p-4 md:p-8 max-w-6xl mx-auto min-h-screen relative flex flex-col">
      <SiteNotice lang={lang} />

      <div className="absolute top-6 right-6 md:top-8 md:right-8 flex gap-3 z-50">
        <button onClick={() => setLang(lang === "ko" ? "en" : "ko")} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs rounded-full transition-colors shadow-sm">
          {lang === "ko" ? "🌐 EN" : "🌐 KO"}
        </button>
        <a href="/admin/login" className="text-2xl opacity-30 hover:opacity-100 transition-opacity" title="임원진 로그인" aria-label="임원진 로그인">⚙️</a>
      </div>

      <div className="flex items-center justify-center gap-3 mt-16 mb-8 md:my-8">
        <Image src="/logo.png" alt="Snuminton Logo" width={80} height={80} className="w-10 h-10 md:w-20 md:h-20 object-contain drop-shadow-sm" priority />
        <h1 className="text-3xl md:text-4xl font-black text-blue-900 tracking-tighter" style={{ fontFamily: "'Oswald', sans-serif", letterSpacing: "0.02em" }}>SNUMINTON</h1>
      </div>

      <div className="bg-white p-4 md:p-6 rounded-3xl shadow-lg border border-gray-100">
        <FullCalendar 
          plugins={[dayGridPlugin, interactionPlugin, luxon3Plugin]}
          initialView="dayGridMonth" 
          events={events} 
          timeZone="Asia/Seoul"
          height="auto" 
          locale={lang === "ko" ? "ko" : "en"} 
          displayEventTime={true} 
          eventTimeFormat={{ hour: 'numeric', minute: '2-digit', meridiem: false, hour12: false }}
          eventClick={(info) => { 
            const ev = info.event; 
            // 🔥 start, end 누락 방지용 로직
            selectedEventId.current = ev.id;
            setSelectedEvent({ 
              ...ev.extendedProps,
              id: ev.id, 
              title: ev.title, 
              start: ev.extendedProps?.start_at || ev.start,
              end: ev.extendedProps?.end_at || ev.end || null
            } as SelectedClubEvent);
            fetchApplicants(ev.id); 
            setActiveTab("info"); 
            setUserType("member"); 
            setIsModalOpen(true); 
          }} 
        />
      </div>

      <div className="mt-16 mb-8 max-w-5xl mx-auto px-2 md:px-0 w-full flex-1 flex flex-col">
        <div className="flex items-center justify-between mb-4 px-1"><h2 className="text-lg font-black text-slate-800">{t.ongoing}</h2></div>
        <div className="flex flex-col gap-8 min-h-[250px]">
          <>
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-l-2 border-blue-500 pl-3"><h3 className="font-black text-blue-700">{t.openRegistration}</h3>{openRegistrationEvents.length > 0 && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-700">{openRegistrationEvents.length}</span>}</div>
                {openRegistrationEvents.length > 0 ? (
                  <div className="flex flex-col gap-3">{openRegistrationEvents.map((event) => renderEventCard(event, false, true))}</div>
                ) : (
                  <p className="rounded-2xl border border-dashed border-blue-100 bg-blue-50/50 px-5 py-4 text-sm font-medium text-slate-500">{t.noOpenRegistration}</p>
                )}
              </section>

              {upcomingEvents.length > 0 && (
                <section className="space-y-3">
                  <h3 className="border-l-2 border-slate-400 pl-3 font-black text-slate-700">{t.upcomingEvents}</h3>
                  <div className="flex flex-col gap-3">{upcomingEvents.map((event) => renderEventCard(event))}</div>
                </section>
              )}

              {activePolls.length > 0 && (
                <section className="space-y-3">
                  <h3 className="border-l-2 border-purple-400 pl-3 font-black text-slate-700">{t.activePolls}</h3>
                  <div className="flex flex-col gap-3">
                    {activePolls.map((poll) => (
                      <div key={poll.id} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:shadow-md transition-all">
                        <div>
                          <span className="text-[10px] font-bold bg-purple-100 text-purple-600 px-2 py-1 rounded-md mb-2 inline-block">{poll.poll_type === "text" ? t.suggestion : t.poll}</span>
                          <h3 className="font-bold text-slate-900 text-base">{poll.title}</h3>
                          {poll.deadline && <p className="text-xs text-slate-500 mt-1">{t.deadline} {new Date(poll.deadline).toLocaleString(lang === "ko" ? "ko-KR" : "en-US")}</p>}
                        </div>
                        <div className="w-full md:w-auto flex gap-2 mt-2 md:mt-0">
                          {poll.poll_type === "text" ? (
                            <><input type="text" placeholder={t.enterText} className="flex-1 md:w-64 px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:border-purple-300" /><button className="px-4 py-2 bg-purple-600 text-white font-bold text-sm rounded-xl hover:bg-purple-700">{t.submit}</button></>
                          ) : (
                            <><button className="flex-1 md:flex-none px-6 py-2.5 bg-blue-50 text-blue-600 font-bold text-sm rounded-xl hover:bg-blue-100">{t.attend}</button><button className="flex-1 md:flex-none px-6 py-2.5 bg-slate-50 text-slate-500 font-bold text-sm rounded-xl hover:bg-slate-100">{t.absent}</button></>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {pastEvents.length > 0 && (
                <section className="border-t border-slate-200 pt-5">
                  <button type="button" onClick={() => setIsPastEventsOpen((open) => !open)} className="w-full flex items-center justify-between px-1 text-left text-slate-500 hover:text-slate-800 transition-colors">
                    <span className="border-l-2 border-slate-300 pl-3 font-bold">{isPastEventsOpen ? t.hidePastEvents : t.showPastEvents} <span className="ml-1 text-xs text-slate-400">({pastEvents.length})</span></span>
                    <span className="text-sm">{isPastEventsOpen ? "▲" : "▼"}</span>
                  </button>
                  {isPastEventsOpen && <div className="mt-3 flex flex-col gap-3">{pastEvents.map((event) => renderEventCard(event, true))}</div>}
                </section>
              )}
          </>
        </div>
      </div>

      <button onClick={() => { if (isAttendanceAuthenticated) { setIsRankingModalOpen(true); } else { setIsAttendanceAuthOpen(true); } }} className="fixed bottom-6 right-6 z-40 bg-slate-900 text-white px-6 py-3.5 rounded-full font-black text-sm shadow-xl hover:bg-slate-800 hover:-translate-y-1 transition-all flex items-center gap-2 border border-slate-700">
        {t.checkAttendance}
      </button>

      {isAttendanceAuthOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[120] p-4" onClick={() => setIsAttendanceAuthOpen(false)}>
          <div className="bg-white p-6 md:p-8 rounded-3xl shadow-2xl w-full max-w-sm border border-slate-100 animate-in fade-in zoom-in duration-200" onClick={e => e.stopPropagation()}>
            <h3 className="font-black text-xl text-slate-900 mb-2">{t.attendanceAuthTitle}</h3><p className="text-xs text-slate-500 mb-6">{t.attendanceAuthDesc}</p>
            <input type="text" placeholder={t.attendanceAuthPlaceholder} className="w-full bg-slate-50 border-2 border-slate-100 p-4 rounded-xl outline-none focus:border-blue-500 text-slate-900 font-bold text-center mb-6 transition-colors" value={attendanceAuthName} onChange={e => setAttendanceAuthName(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAttendanceAuth()} autoFocus />
            <div className="flex gap-2"><button onClick={() => setIsAttendanceAuthOpen(false)} className="flex-1 py-3.5 bg-slate-100 text-slate-500 font-bold rounded-xl hover:bg-slate-200 transition-colors">{t.cancel}</button><button disabled={isPending("attendance-auth")} aria-busy={isPending("attendance-auth")} onClick={handleAttendanceAuth} className="flex-1 py-3.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-lg shadow-blue-500/30">{isPending("attendance-auth") ? t.checking : t.enter}</button></div>
          </div>
        </div>
      )}

      {isRankingModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[110] p-4 md:p-6 transition-all" onClick={() => setIsRankingModalOpen(false)}>
          <div className="bg-white w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh] animate-in fade-in zoom-in duration-200" onClick={(e) => e.stopPropagation()}>
            <div className="bg-slate-900 text-white p-5 md:p-6 flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-800 rounded-xl max-w-sm mx-auto w-full" role="tablist" aria-label="출석 조회 방식">
                <button type="button" role="tab" aria-selected={attendanceViewMode === "month"} onClick={() => selectAttendanceViewMode("month")} className={`py-2.5 rounded-lg text-sm font-black transition-colors ${attendanceViewMode === "month" ? "bg-white text-blue-600 shadow-sm" : "text-slate-300 hover:text-white"}`}>{t.monthView}</button>
                <button type="button" role="tab" aria-selected={attendanceViewMode === "range"} onClick={() => selectAttendanceViewMode("range")} className={`py-2.5 rounded-lg text-sm font-black transition-colors ${attendanceViewMode === "range" ? "bg-white text-blue-600 shadow-sm" : "text-slate-300 hover:text-white"}`}>{t.customPeriod}</button>
              </div>
              {attendanceViewMode === "month" ? (
                <div className="flex items-center gap-4 w-full justify-between">
                  <button onClick={() => moveRankingMonth(-1)} className="w-10 h-10 flex items-center justify-center bg-slate-800 rounded-full hover:bg-slate-700 transition-colors font-bold" title="이전 달 보기">◀</button>
                  <h2 className="text-lg md:text-xl font-black tracking-tight text-center">{rankingYear}. {String(rankingMonth).padStart(2, '0')} {t.attendanceTitle}</h2>
                  <button onClick={() => moveRankingMonth(1)} className="w-10 h-10 flex items-center justify-center bg-slate-800 rounded-full hover:bg-slate-700 transition-colors font-bold" title="다음 달 보기">▶</button>
                </div>
              ) : (
                <div className="flex flex-col gap-3 border-t border-slate-700 pt-4">
                  <h2 className="text-lg md:text-xl font-black tracking-tight text-center">{attendanceDateRange ? `${attendanceDateRange.startDate} ~ ${attendanceDateRange.endDate} ${t.attendanceTitle}` : t.attendanceTitle}</h2>
                  <div className="flex flex-col md:flex-row gap-2 md:items-end md:justify-center">
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-300">{t.startDate}<input type="date" value={attendanceStartDate} onChange={(e) => setAttendanceStartDate(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white" /></label>
                      <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-300">{t.endDate}<input type="date" value={attendanceEndDate} onChange={(e) => setAttendanceEndDate(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white" /></label>
                    </div>
                    <button onClick={applyCustomAttendanceRange} className="px-4 py-2 bg-blue-500 hover:bg-blue-400 rounded-lg text-sm font-bold">{t.viewPeriod}</button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-auto bg-slate-50 p-0 custom-scrollbar">
              <table className="w-full text-xs md:text-sm text-center min-w-max border-collapse">
                <thead>
                  <tr className="bg-white text-slate-500 font-bold border-b-2 border-slate-200">
                    <th className="p-2 md:p-3 sticky left-0 bg-white z-10 w-8 md:w-12 border-r border-slate-100">{t.rank}</th><th className="p-2 md:p-3 sticky left-8 md:left-12 bg-white z-10 w-16 md:w-24 text-left shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] border-r border-slate-100">{t.name}</th><th className="p-2 md:p-3 w-12 md:w-16 text-blue-600 bg-blue-50/30 border-r border-slate-100">{t.total}</th>
                    {monthEventsList.map(ev => (
                      <th key={ev.id} className="p-1 md:p-2 min-w-[36px] md:min-w-[45px] border-r border-slate-100 bg-white">
                        <div className="flex flex-col items-center"><span className="text-[8px] md:text-[10px] text-slate-400 font-medium mb-0.5">{ev.type === 'normal' ? t.regular : ev.type === 'lesson' ? t.lesson : ev.type === 'lightning' ? t.lightning : t.special}</span><span className="text-slate-800 font-black">{new Date(ev.start_at).getDate()}</span></div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isRankingLoading ? <tr><td colSpan={100} className="p-10 text-slate-400" role="status">{t.checking}</td></tr> : rankingError ? <tr><td colSpan={100} className="p-10 text-rose-600" role="alert">{rankingError} <button className="underline" onClick={() => void fetchRanking()}>{lang === "ko" ? "다시 시도" : "Retry"}</button></td></tr> : monthlyRanking.length === 0 ? <tr><td colSpan={100} className="p-10 text-center text-slate-400">{t.noMembers}</td></tr> : monthlyRanking.map((stat, idx) => (
                    <tr key={stat.id} className="hover:bg-slate-50 transition-colors bg-white">
                      <td className="p-2 md:p-3 text-slate-400 font-bold sticky left-0 bg-white/95 backdrop-blur-sm z-10 border-r border-slate-50">{idx + 1}</td><td className="p-2 md:p-3 text-left font-bold text-slate-800 sticky left-8 md:left-12 bg-white/95 backdrop-blur-sm z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] border-r border-slate-50 max-w-[4rem] md:max-w-none truncate">{stat.name}</td><td className="p-2 md:p-3 font-black text-blue-600 bg-blue-50/30 border-r border-slate-50">{stat.count}</td>
                      {monthEventsList.map(ev => {
                        const status = stat.attendanceRecord[ev.id];
                        return <td key={ev.id} className="p-1.5 md:p-2 border-r border-slate-50 text-base">{status === 'present' ? <span title="출석">🟢</span> : status === 'late' ? <span title="지각">🔺</span> : status === 'absent' ? <span className="text-red-300 font-bold text-[10px] md:text-xs" title="불참">✕</span> : <span className="text-slate-200 font-light text-[10px] md:text-xs">-</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button onClick={() => setIsRankingModalOpen(false)} className="w-full py-5 bg-white text-slate-500 text-sm font-bold border-t border-slate-200 hover:text-slate-800 hover:bg-slate-50 transition-colors uppercase tracking-widest z-20">{t.close}</button>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-end md:items-center justify-center z-[100] p-0 md:p-6 transition-all" onClick={resetAndCloseModal}>
          <div className="bg-white w-full max-w-5xl rounded-t-[2rem] md:rounded-[2rem] overflow-hidden shadow-2xl flex flex-col h-[85vh] md:h-[80vh] border border-white/20 animate-in fade-in zoom-in duration-200" onClick={(e) => e.stopPropagation()}>
            <div className="flex md:hidden border-b border-slate-100 bg-slate-50/50">
              <button onClick={() => setActiveTab("info")} className={`flex-1 py-5 text-sm font-bold transition-all ${activeTab === "info" ? "text-blue-600 border-b-2 border-blue-600 bg-white" : "text-slate-400"}`}>{t.infoTab}</button>
              {selectedEvent?.allow_registration !== false && (
                <button onClick={() => setActiveTab("list")} className={`flex-1 py-5 text-sm font-bold transition-all ${activeTab === "list" ? "text-blue-600 border-b-2 border-blue-600 bg-white" : "text-slate-400"}`}>{t.listTab} <span className="ml-1 opacity-60">{applicants.filter(a => a.user_type !== 'ob').length}</span></button>
              )}
            </div>
            <div className="flex flex-col md:flex-row overflow-hidden flex-1 min-h-0">
              <div className={`flex-1 p-8 md:p-12 overflow-y-auto custom-scrollbar ${activeTab === 'info' ? 'block' : 'hidden md:block'}`}>
                <div className="mb-8">
                  <div className="flex items-center gap-2 mb-3">
                    <span className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider ${selectedEvent?.type === 'lightning' ? 'bg-amber-50 text-amber-600' : 'bg-blue-50 text-blue-600'}`}>{selectedEvent?.type === 'normal' ? t.regular : selectedEvent?.type === 'lesson' ? t.lesson : selectedEvent?.type === 'lightning' ? t.lightning : t.special}</span>
                  </div>
                  <h2 className="text-3xl font-black text-slate-900 leading-tight mb-4">{selectedEvent?.title}</h2>
                  <div className="grid grid-cols-1 gap-3 text-slate-600">
                    <div className="flex items-center gap-3 text-sm font-medium"><span className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-lg">📅</span>{selectedEvent && new Date(selectedEvent.start).toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}</div>
                    <div className="flex items-center gap-3 text-sm font-medium"><span className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-lg">📍</span>{selectedEvent?.location || t.unspecified}</div>
                    {selectedEvent?.allow_registration !== false && (
                      <div className="flex items-center gap-3 text-sm font-medium"><span className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-lg">👥</span>{t.capacity} {selectedEvent?.max_capacity}{t.persons}</div>
                    )}
                  </div>

                  {selectedEvent?.allow_registration !== false && (selectedEvent?.type === "normal" || selectedEvent?.type === "lesson") && (
                    <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                      <p className="font-bold">{t.obPolicy}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs" aria-live="polite">
                        <span>{currentApplicants?.status === "loaded" ? `${t.obCount}: ${obCount} / ${MAX_OB_APPLICATIONS_PER_EVENT}${obCapacityReached ? ` · ${t.obFull}` : ""}` : currentApplicants?.status === "error" ? t.applicantsUnavailable : t.checking}</span>
                        <button type="button" disabled={currentApplicants?.status === "loading"} onClick={() => selectedEvent && void fetchApplicants(selectedEvent.id)} className="font-bold underline underline-offset-2 disabled:opacity-50">{t.refreshApplicants}</button>
                      </div>
                    </div>
                  )}

                  {selectedEvent?.participating_execs && selectedEvent.participating_execs.length > 0 && (
                    <div className="mt-6 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
                      <h4 className="text-[11px] font-bold text-slate-500 mb-2.5 uppercase tracking-wide">👑 {t.participatingExecs}</h4>
                      <div className="flex flex-wrap gap-2">
                        {[...selectedEvent.participating_execs].sort((a, b) => {
                          const roleA = executives.find(e => e.name === a)?.user_type || '임원진';
                          const roleB = executives.find(e => e.name === b)?.user_type || '임원진';
                          const roleOrder: Record<string, number> = { '회장': 1, '부회장': 2, '임원진': 3 };
                          return (roleOrder[roleA] || 4) - (roleOrder[roleB] || 4);
                        }).map((execName: string) => {
                          const execInfo = executives.find(e => e.name === execName);
                          const role = execInfo ? execInfo.user_type : '임원진';
                          
                          let containerStyle = "bg-slate-100 text-slate-700 border-slate-300 shadow-sm"; 
                          if (role === '회장') containerStyle = "bg-blue-600 text-white shadow-sm border-transparent";
                          else if (role === '부회장') containerStyle = "bg-sky-100 text-sky-800 border-sky-200";

                          return (
                            <div key={execName} className={`flex items-center justify-center px-3.5 py-1.5 rounded-xl border text-xs font-black tracking-wide ${containerStyle}`}>
                              {execName}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-4 pt-8 border-t border-slate-100">
                  {selectedEvent?.allow_registration === false ? (
                    <div className="p-6 bg-slate-50 border border-slate-100 rounded-2xl text-center">
                      <p className="font-bold text-slate-500">참가 신청을 받지 않는 일정입니다.</p>
                    </div>
                  ) : (
                    <>
                      <div className="group">
                        <label className="block text-xs font-bold text-slate-400 mb-1.5 ml-1">{t.appName}</label>
                        <input type="text" placeholder="" className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-4 outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-900 font-semibold" value={userName} onChange={(e) => setUserName(e.target.value)} onKeyDown={handleKeyDown} />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="col-span-2">
                          <label className="block text-xs font-bold text-slate-400 mb-1.5 ml-1">{t.memberType}</label>
                          <select className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-4 outline-none focus:border-blue-500 focus:bg-white transition-all text-slate-900 font-semibold appearance-none" value={userType} onChange={(e) => setUserType(e.target.value as "member" | "ob" | "guest")}>
                            <option value="member">{t.member}</option>
                            {selectedEvent?.type !== 'special' && <option value="ob">{t.ob}</option>}
                            {selectedEvent?.type !== 'special' && selectedEvent?.allow_guests !== false && <option value="guest">{t.guest}</option>}
                          </select>
                          {selectedEvent?.type !== 'special' && selectedEvent?.allow_guests === false && (
                            <p className="text-[11px] text-rose-500 mt-2 ml-1 font-bold">🚫 이 일정은 게스트 신청을 받지 않습니다.</p>
                          )}
                        </div>
                      </div>

                      {selectedEvent?.ask_level && (
                        <div className="space-y-2 pt-2">
                          <label className="block text-xs font-bold text-slate-400 ml-1">{t.levelAsk}</label>
                          <div className="grid grid-cols-3 gap-2">
                            <button onClick={() => setUserLevel("A/B")} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${userLevel === 'A/B' ? 'border-pink-500 bg-pink-50 text-pink-600' : 'border-slate-100 text-slate-400'}`}>상</button>
                            <button onClick={() => setUserLevel("C")} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${userLevel === 'C' ? 'border-pink-500 bg-pink-50 text-pink-600' : 'border-slate-100 text-slate-400'}`}>중</button>
                            <button onClick={() => setUserLevel("D/초심")} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${userLevel === 'D/초심' ? 'border-pink-500 bg-pink-50 text-pink-600' : 'border-slate-100 text-slate-400'}`}>하</button>
                          </div>
                        </div>
                      )}

                      {userType === "guest" && (
                        <div className="space-y-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-400 mb-1.5 ml-1">{t.phoneLabel}</label>
                            <input type="text" placeholder="" className="w-full bg-orange-50 border-2 border-orange-100 rounded-2xl p-4 outline-none focus:border-orange-400 text-slate-900 font-semibold transition-all" value={phoneNum} onKeyDown={handleKeyDown} onChange={(e) => setPhoneNum(e.target.value)} />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-400 mb-1.5 ml-1">{t.guestPw}</label>
                            <input type="password" placeholder="" className="w-full bg-orange-50 border-2 border-orange-100 rounded-2xl p-4 outline-none focus:border-orange-400 text-slate-900 font-semibold transition-all" value={guestPw} onKeyDown={handleKeyDown} onChange={(e) => setGuestPw(e.target.value)} />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-400 mb-1.5 ml-1">신청 경로</label>
                            <select value={guestSource} onChange={(e) => setGuestSource(e.target.value)} className="w-full bg-orange-50 border-2 border-orange-100 rounded-2xl p-4 outline-none focus:border-orange-400 text-slate-900 font-semibold transition-all appearance-none">
                              <option value="인스타">인스타</option>
                              <option value="홍보 글">홍보 글</option>
                              <option value="부원 소개">부원 소개</option>
                            </select>
                          </div>
                          {guestSource === "부원 소개" && (
                            <div>
                              <label className="block text-xs font-bold text-slate-400 mb-1.5 ml-1">소개해준 부원 이름</label>
                              <input type="text" placeholder="" className="w-full bg-orange-50 border-2 border-orange-100 rounded-2xl p-4 outline-none focus:border-orange-400 text-slate-900 font-semibold transition-all" value={guestReferrer} onChange={(e) => setGuestReferrer(e.target.value)} />
                            </div>
                          )}
                        </div>
                      )}
                      {selectedEvent?.type === 'normal' && (
                        <div className="space-y-2 pt-2">
                          <label className="block text-xs font-bold text-slate-400 ml-1 uppercase">Participation Type</label>
                          <div className="grid grid-cols-3 gap-2">
                            <button onClick={() => setParticipationType("full")} className={`py-2 text-[11px] font-bold rounded-xl border-2 transition-all ${participationType === 'full' ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-slate-100 text-slate-400'}`}>Full (19-22)</button>
                            <button onClick={() => setParticipationType("partial_7_9")} className={`py-2 text-[11px] font-bold rounded-xl border-2 transition-all ${participationType === 'partial_7_9' ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-slate-100 text-slate-400'}`}>Part (19-21)</button>
                            <button onClick={() => setParticipationType("partial_8_10")} className={`py-2 text-[11px] font-bold rounded-xl border-2 transition-all ${participationType === 'partial_8_10' ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-slate-100 text-slate-400'}`}>Part (20-22)</button>
                          </div>
                        </div>
                      )}
                      {selectedEvent?.type === 'lesson' && (
                        <div className="space-y-2 pt-2">
                          <label className="block text-xs font-bold text-slate-400 ml-1">{t.lessonChoice}</label>
                          <div className="grid grid-cols-2 gap-2">
                            <button onClick={() => setLessonChoice("tue_thu")} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${lessonChoice === 'tue_thu' ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-slate-100 text-slate-400'}`}>{t.tueThu}</button>
                            <button onClick={() => setLessonChoice("sat")} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${lessonChoice === 'sat' ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-slate-100 text-slate-400'}`}>{t.sat}</button>
                          </div>
                        </div>
                      )}
                      {selectedEvent?.has_afterparty && (
                        <div className="space-y-2 pt-2">
                          <label className="block text-xs font-bold text-slate-400 ml-1">{t.afterparty}</label>
                          <div className="grid grid-cols-2 gap-2">
                            <button onClick={() => setAfterpartyJoin(true)} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${afterpartyJoin === true ? 'border-emerald-500 bg-emerald-50 text-emerald-600' : 'border-slate-100 text-slate-400'}`}>{t.join}</button>
                            <button onClick={() => setAfterpartyJoin(false)} className={`py-3 text-sm font-bold rounded-xl border-2 transition-all ${afterpartyJoin === false ? 'border-slate-300 bg-slate-50 text-slate-600' : 'border-slate-100 text-slate-400'}`}>{t.decline}</button>
                          </div>
                        </div>
                      )}
                      <button disabled={status.disabled || isSubmitting} onClick={handleApplyClick} className={`w-full py-5 rounded-2xl font-black text-lg shadow-xl shadow-blue-500/20 transition-all active:scale-[0.98] mt-2 ${status.style}`}>
                        {isSubmitting ? "처리 중..." : status.text}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {selectedEvent?.allow_registration !== false && (
                <div className={`w-full md:w-[400px] bg-slate-50 p-8 md:p-12 border-l border-slate-100 flex-col h-full overflow-hidden ${activeTab === 'list' ? 'flex' : 'hidden md:flex'}`}>
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="text-xl font-black text-slate-900">{t.listTab}</h3>
                    <span className="bg-white px-3 py-1 rounded-full text-blue-600 text-xs font-black shadow-sm border border-slate-200">
                      {applicants.filter(a => a.user_type !== 'ob').length} / {selectedEvent?.max_capacity}
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar min-h-0">
                  {(selectedEvent?.type === "normal" || selectedEvent?.type === "lesson") && currentApplicants?.status === "loaded" && (
                    <p className="mb-4 text-xs font-bold text-blue-700">{t.obCount}: {obCount} / {MAX_OB_APPLICATIONS_PER_EVENT}</p>
                  )}
                  {applicants.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 py-10"><p className="text-[11px] font-medium">{t.noApplicants}</p></div>
                  ) : (
                    <div className="divide-y divide-white/50 border-t border-slate-100">
                      {(() => {
                        const obApps = applicants.filter(a => a.user_type === 'ob');
                        const regApps = applicants.filter(a => a.user_type !== 'ob');
                        
                        const displayApps = [
                          ...obApps.map(app => ({ 
                            ...app, 
                            displayIndex: '-', 
                            isWaitlisted: false, 
                            waitlistNumber: 0 
                          })),
                          ...regApps.map((app, i) => {
                            const capacity = selectedEvent?.max_capacity ?? 0;
                            const isWaitlisted = i >= capacity;
                            const waitlistNumber = isWaitlisted ? i - capacity + 1 : 0;
                            return { 
                              ...app, 
                              displayIndex: String(i + 1).padStart(2, '0'), 
                              isWaitlisted, 
                              waitlistNumber 
                            };
                          })
                        ];

                        return displayApps.map((app, i) => {
                          let rowColor = "bg-white hover:bg-slate-50 transition-colors"; 
                          let badgeColor = "bg-slate-100 text-slate-400";
                          if (app.user_type === 'guest') { rowColor = "bg-emerald-50/80 hover:bg-emerald-100/80 transition-colors"; badgeColor = "bg-emerald-200 text-emerald-700"; } 
                          else if (app.user_type === 'ob') { rowColor = "bg-blue-50/80 hover:bg-blue-100/80 transition-colors"; badgeColor = "bg-blue-600/20 text-blue-700"; } 
                          else if (app.participation_type !== 'full') { rowColor = "bg-amber-50/80 hover:bg-amber-100/80 transition-colors"; badgeColor = "bg-amber-200 text-amber-700"; }
                          return (
                            <div key={app.id || i} className={`flex justify-between items-center py-2 px-3 group flex-wrap md:flex-nowrap ${rowColor} ${app.isWaitlisted ? 'opacity-40 grayscale hover:opacity-60' : ''}`}>
                              <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden mr-2">
                                <span className="text-[10px] font-black opacity-30 w-4 flex-shrink-0 text-center">{app.displayIndex}</span>
                                <div className="flex items-center gap-1.5 min-w-0 truncate">
                                  <span className="font-bold text-slate-800 text-[12px] truncate leading-none">{app.user_name}</span>
                                  <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase leading-none flex-shrink-0 scale-90 ${badgeColor}`}>{app.user_type === 'member' || app.user_type === '회장' || app.user_type === '부회장' || app.user_type === '임원진' ? t.member : app.user_type === 'ob' ? t.ob : t.guest}</span>
                                  {app.isWaitlisted && <span className="text-[8px] font-bold bg-slate-700 text-white px-1.5 py-0.5 rounded leading-none flex-shrink-0">{t.waitlist} {app.waitlistNumber}</span>}
                                  {app.lesson_choice === 'tue_thu' && <span className="text-[8px] font-bold bg-blue-100 text-blue-600 px-1 py-0.5 rounded">{t.tueThu}</span>}
                                  {app.lesson_choice === 'sat' && <span className="text-[8px] font-bold bg-blue-100 text-blue-600 px-1 py-0.5 rounded">{t.sat}</span>}
                                  {app.afterparty_join && <span className="text-[10px]">🍻</span>}
                                  {app.level && (
                                    <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border ${
                                      app.level === 'A/B' ? 'bg-red-50 text-red-600 border-red-200' :
                                      app.level === 'C' ? 'bg-amber-50 text-amber-600 border-amber-200' :
                                      'bg-emerald-50 text-emerald-600 border-emerald-200'
                                    }`}>
                                      {app.level === 'A/B' ? '상' : app.level === 'C' ? '중' : '하'}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap ml-auto text-right">
                                {app.participation_type !== 'full' && (
                                  <span className="text-[8px] font-black bg-white/60 text-amber-600 px-1 py-0.5 rounded border border-amber-200 leading-none">
                                    {app.participation_type === 'partial_7_9' ? '19-21' : '20-22'}
                                  </span>
                                )}
                                {app.applied_at && (
                                  <div className="flex items-baseline gap-1 tabular-nums">
                                    <span className="text-[9px] font-medium text-slate-400">{new Date(app.applied_at).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: '2-digit', day: '2-digit' }).replace('.', '/').replace('.', '')}</span>
                                    <span className="text-[10px] font-bold text-slate-500">{new Date(app.applied_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                  </div>
                </div>
              )}
            </div>
            <button onClick={resetAndCloseModal} className="hidden md:block w-full py-6 bg-white text-slate-400 text-xs font-bold border-t border-slate-100 hover:text-slate-600 hover:bg-slate-50 transition-all uppercase tracking-widest">{t.close}</button>
          </div>
        </div>
      )}

      {isGuestPaymentModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[200] p-4" onClick={() => setIsGuestPaymentModalOpen(false)}>
          <div className="bg-white p-6 md:p-8 rounded-3xl shadow-2xl w-full max-w-sm border border-slate-100 flex flex-col items-center animate-in fade-in zoom-in duration-200" onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center text-2xl mb-4">💸</div>
            <h3 className="font-black text-xl text-slate-900 mb-2">{t.guestPaymentTitle}</h3>
            <div className="text-sm text-slate-600 text-center mb-6 w-full">
              <p className="leading-relaxed mb-4">{t.guestPaymentDesc}</p>
              
              <button 
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(paymentSettings.bankAccount);
                    showToast("계좌번호가 복사되었습니다! 📋", "success");
                  } catch {
                    showToast("계좌번호를 복사하지 못했습니다.", "error");
                  }
                }}
                className="w-full flex items-center justify-between font-black text-slate-800 bg-slate-100 hover:bg-slate-200 px-4 py-3 rounded-xl transition-all active:scale-95 group"
                title="클릭해서 복사하기"
              >
                <div className="flex-1 flex flex-col items-center justify-center leading-tight">
                  <span className="text-[13px] md:text-sm">{paymentSettings.bankName} {paymentSettings.bankAccount}</span>
                  <span className="text-[11px] md:text-xs text-slate-500 font-bold mt-1">예금주: {paymentSettings.accountHolder}</span>
                </div>
                <span className="text-slate-400 group-hover:text-blue-500 transition-colors text-lg flex-shrink-0">📋</span>
              </button>
              <p className="text-[10px] text-slate-400 mt-2">박스를 클릭하면 계좌번호가 복사됩니다.</p>
            </div>

            <div className="flex gap-2 w-full">
              <button onClick={() => setIsGuestPaymentModalOpen(false)} className="flex-1 py-3.5 bg-slate-100 text-slate-500 font-bold rounded-xl hover:bg-slate-200 transition-colors">{t.cancel}</button>
              <button disabled={isSubmitting} onClick={executeApplication} className="flex-1 py-3.5 bg-amber-500 text-white font-bold rounded-xl hover:bg-amber-600 transition-colors shadow-lg shadow-amber-500/30">{isSubmitting ? "처리 중..." : t.paymentCompleted}</button>
            </div>
          </div>
        </div>
      )}

      {feedbackUi}

      <footer className="mt-auto pt-16 pb-8 text-center text-[10px] md:text-xs text-slate-400 font-medium">
        <p>© 2026 SNUMINTON. | Developed by 이주원</p>
      </footer>

    </main>
  );
}
