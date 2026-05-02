// services/attendanceService.ts
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDocs,
  getDoc,
  onSnapshot,
  serverTimestamp,
  query,
  where,
  arrayUnion,
  Timestamp,
} from "firebase/firestore";
import { firestore } from "@/../../firebase/configFirebase";
import {
  getScheduleById,
  ClassroomSchedule,
  EnrolledStudent,
} from "./scheduleService";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ScheduleType = "MWF" | "TTH" | "FS";

export type AttendanceStatus = "Present" | "Late" | "Absent";

/**
 * A single day's attendance log entry stored inside an attendance document.
 * One entry is appended per session/class day.
 */
export type TimeLog = {
  date:             string;           // "YYYY-MM-DD" — the session date
  attendanceStatus: AttendanceStatus; // manually set by teacher
};

/**
 * One attendance document per student per schedule (subject).
 * All daily logs are stored as an array inside this single document.
 */
export type AttendanceRecord = {
  id?: string;

  // ── Student identifiers ──────────────────────────────────────────────────
  student_doc_id: string;   // Firestore doc ID of the student
  student_id:     string;   // e.g. "2026-00001"
  student_name:   string;

  // ── Schedule identifiers ─────────────────────────────────────────────────
  schedule_id:    string;   // Firestore doc ID of the classroom_schedule
  subject_name:   string;
  classroom_name: string;
  schedule_type:  ScheduleType;
  time_start:     string;   // scheduled class start  e.g. "08:00"
  time_end:       string;   // scheduled class end    e.g. "10:00"

  // ── Daily logs ───────────────────────────────────────────────────────────
  time_logs: TimeLog[];

  created_at?: Timestamp | Date;
  updated_at?: Timestamp | Date;
};

export type EnrolledSubject = {
  schedule_id:    string;
  subject_name:   string;
  classroom_name: string;
  instructor:     string;
  schedule_type:  ScheduleType;
  start_date:     string;
  end_date:       string;
  time_start:     string;
  time_end:       string;
  enrolled_at:    Timestamp | Date;
};

export type Student = {
  id?:               string;
  student_id:        string;
  full_name:         string;
  email:             string;
  contact:           string;
  address:           string;
  birthdate:         string;
  year_level:        string;
  section:           string;
  gender:            string;
  guardian_name:     string;
  guardian_contact:  string;
  enrolled_subjects: EnrolledSubject[];
  status?:           "Active" | "Inactive";
  created_at?:       Timestamp | Date;
  updated_at?:       Timestamp | Date;
};

// ─── Collection references ────────────────────────────────────────────────────

const STUDENTS_COL   = "students";
const ATTENDANCE_COL = "attendance";

// ─── Internal helpers ─────────────────────────────────────────────────────────

async function assertStudentEnrolled(
  scheduleId:   string,
  studentDocId: string
): Promise<ClassroomSchedule> {
  const schedule = await getScheduleById(scheduleId);
  if (!schedule) throw new Error(`Schedule "${scheduleId}" not found.`);

  const isEnrolled = schedule.enrolled_students.some(
    (s: EnrolledStudent) => s.uid === studentDocId
  );
  if (!isEnrolled) {
    throw new Error(
      `Student "${studentDocId}" is not enrolled in schedule "${scheduleId}".`
    );
  }
  return schedule;
}

function warnIfInvalidSessionDate(
  schedule: ClassroomSchedule,
  date:     string
): void {
  const sessions = schedule.sessions ?? [];
  if (sessions.length === 0) {
    console.warn(
      `[attendanceService] Schedule "${schedule.id}" has no sessions array. ` +
      `Logging attendance for "${date}" anyway.`
    );
    return;
  }
  if (!sessions.some((s) => s.date === date)) {
    console.warn(
      `[attendanceService] "${date}" is not in the sessions list for ` +
      `schedule "${schedule.id}". Logging attendance anyway. ` +
      `Available dates: ${sessions.map((s) => s.date).join(", ")}`
    );
  }
}

async function findAttendanceDoc(
  scheduleId:   string,
  studentDocId: string
): Promise<{ id: string; data: AttendanceRecord } | null> {
  const q = query(
    collection(firestore, ATTENDANCE_COL),
    where("schedule_id",    "==", scheduleId),
    where("student_doc_id", "==", studentDocId)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, data: { id: d.id, ...d.data() } as AttendanceRecord };
}

// ─── ATTENDANCE: CREATE / LOG ─────────────────────────────────────────────────

/**
 * Log an attendance entry for one session day.
 *
 * Behaviour:
 *  1. Validates student is enrolled in the schedule.
 *  2. Warns if `date` doesn't match a session (non-blocking).
 *  3. No attendance doc exists → creates one with the first TimeLog.
 *  4. Doc exists but date not yet logged → appends a new TimeLog.
 *  5. Doc exists and date already logged → throws (use updateAttendanceStatus).
 *
 * Returns the Firestore doc ID of the attendance document.
 */
export async function logAttendance(data: {
  student_doc_id:   string;
  student_id:       string;
  student_name:     string;
  schedule_id:      string;
  date:             string;           // "YYYY-MM-DD"
  attendanceStatus: AttendanceStatus;
}): Promise<string> {
  const schedule = await assertStudentEnrolled(data.schedule_id, data.student_doc_id);
  warnIfInvalidSessionDate(schedule, data.date);

  const newLog: TimeLog = {
    date:             data.date,
    attendanceStatus: data.attendanceStatus,
  };

  const existing = await findAttendanceDoc(data.schedule_id, data.student_doc_id);

  if (!existing) {
    // Create a brand-new attendance doc
    const ref = await addDoc(collection(firestore, ATTENDANCE_COL), {
      student_doc_id:  data.student_doc_id,
      student_id:      data.student_id,
      student_name:    data.student_name,
      schedule_id:     data.schedule_id,
      subject_name:    schedule.subject_name,
      classroom_name:  schedule.classroom_name,
      schedule_type:   schedule.schedule_type,
      time_start:      schedule.time_start,
      time_end:        schedule.time_end,
      time_logs:       [newLog],
      created_at:      serverTimestamp(),
      updated_at:      serverTimestamp(),
    });
    return ref.id;
  }

  // Guard: do not append a duplicate log for the same date
  const alreadyLogged = (existing.data.time_logs ?? []).some((l) => l.date === data.date);
  if (alreadyLogged) {
    throw new Error(
      `Attendance for student "${data.student_doc_id}" on "${data.date}" is already logged. ` +
      `Use updateAttendanceStatus() to modify it.`
    );
  }

  await updateDoc(doc(firestore, ATTENDANCE_COL, existing.id), {
    time_logs:  arrayUnion(newLog),
    updated_at: serverTimestamp(),
  });

  return existing.id;
}

// ─── ATTENDANCE: UPDATE STATUS ────────────────────────────────────────────────

/**
 * Update the `attendanceStatus` on an existing TimeLog for a specific date.
 * If a log for that date doesn't exist yet, it is appended automatically.
 */
export async function updateAttendanceStatus(
  attendanceDocId:  string,
  date:             string,           // "YYYY-MM-DD"
  attendanceStatus: AttendanceStatus
): Promise<void> {
  const snap = await getDoc(doc(firestore, ATTENDANCE_COL, attendanceDocId));
  if (!snap.exists()) throw new Error("Attendance document not found.");

  const record    = snap.data() as AttendanceRecord;
  const existingLogs = record.time_logs ?? [];
  const logExists = existingLogs.some((l) => l.date === date);

  let updatedLogs: TimeLog[];

  if (logExists) {
    // Patch the existing entry for that date
    updatedLogs = existingLogs.map((log) =>
      log.date === date ? { ...log, attendanceStatus } : log
    );
  } else {
    // Append a new entry for that date
    updatedLogs = [...existingLogs, { date, attendanceStatus }];
  }

  await updateDoc(doc(firestore, ATTENDANCE_COL, attendanceDocId), {
    time_logs:  updatedLogs,
    updated_at: serverTimestamp(),
  });
}

/**
 * Upsert helper used by the UI:
 * - Creates the attendance doc + first log if nothing exists yet.
 * - Updates the status if a doc/log already exists.
 *
 * This is the single function the component should call on "Submit".
 */
export async function saveAttendanceStatus(data: {
  student_doc_id:   string;
  student_id:       string;
  student_name:     string;
  schedule_id:      string;
  date:             string;
  attendanceStatus: AttendanceStatus;
  attDocId:         string | null;    // pass null if doc doesn't exist yet
}): Promise<void> {
  if (!data.attDocId) {
    // No doc yet — logAttendance will create it
    await logAttendance({
      student_doc_id:   data.student_doc_id,
      student_id:       data.student_id,
      student_name:     data.student_name,
      schedule_id:      data.schedule_id,
      date:             data.date,
      attendanceStatus: data.attendanceStatus,
    });
    return;
  }

  // Doc exists — update or append the log for this date
  await updateAttendanceStatus(data.attDocId, data.date, data.attendanceStatus);
}

// ─── ATTENDANCE: READ ─────────────────────────────────────────────────────────

export function subscribeToAttendance(
  callback: (records: AttendanceRecord[]) => void
): () => void {
  return onSnapshot(collection(firestore, ATTENDANCE_COL), (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AttendanceRecord)));
  });
}

export function subscribeToAttendanceBySchedule(
  scheduleId: string,
  callback:   (records: AttendanceRecord[]) => void
): () => void {
  const q = query(
    collection(firestore, ATTENDANCE_COL),
    where("schedule_id", "==", scheduleId)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AttendanceRecord)));
  });
}

export function subscribeToAttendanceByStudent(
  studentDocId: string,
  callback:     (records: AttendanceRecord[]) => void
): () => void {
  const q = query(
    collection(firestore, ATTENDANCE_COL),
    where("student_doc_id", "==", studentDocId)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AttendanceRecord)));
  });
}

// ─── STUDENTS: READ / WRITE ───────────────────────────────────────────────────

export function subscribeToStudents(
  callback: (students: Student[]) => void
): () => void {
  return onSnapshot(collection(firestore, STUDENTS_COL), (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Student)));
  });
}

export async function updateStudent(
  id:   string,
  data: Partial<Omit<Student, "id">>
): Promise<void> {
  await updateDoc(doc(firestore, STUDENTS_COL, id), {
    ...data,
    updated_at: serverTimestamp(),
  });
}

export async function deleteStudentDoc(id: string): Promise<void> {
  const { deleteDoc } = await import("firebase/firestore");
  await deleteDoc(doc(firestore, STUDENTS_COL, id));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Index a student's time_logs by date for O(1) lookups.
 */
export function buildLogsByDate(
  record: AttendanceRecord
): Map<string, TimeLog> {
  return new Map((record.time_logs ?? []).map((l) => [l.date, l]));
}

/**
 * Compute summary stats from a student's time_logs array.
 */
export function summariseLogs(logs: TimeLog[]): {
  total:   number;
  present: number;
  late:    number;
  absent:  number;
} {
  return logs.reduce(
    (acc, log) => {
      acc.total++;
      if      (log.attendanceStatus === "Present") acc.present++;
      else if (log.attendanceStatus === "Late")    acc.late++;
      else                                          acc.absent++;
      return acc;
    },
    { total: 0, present: 0, late: 0, absent: 0 }
  );
}