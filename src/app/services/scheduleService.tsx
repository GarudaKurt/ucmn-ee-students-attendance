// services/scheduleService.ts
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  query,
  where,
  Timestamp,
  DocumentData,
} from "firebase/firestore";
import { firestore } from "@/../../firebase/configFirebase";


export type ScheduleType = "MWF" | "TTH" | "FS";

export type EnrolledStudent = {
  uid: string;
  displayName: string;
  email: string;
  enrolledAt: Timestamp | Date;
};

export type SessionDate = {
  date: string;       
  dayOfWeek: string; 
};

export type ClassroomSchedule = {
  id?: string;
  classroom_name: string;
  subject_name: string;
  instructor: string;
  schedule_type: ScheduleType;
  start_date: string;           
  end_date: string;           
  time_start: string;
  time_end: string;
  status: "Active" | "Upcoming" | "Completed";
  enrolled_students: EnrolledStudent[];
  sessions: SessionDate[];
  max_students?: number;
  created_at?: Timestamp | Date;
  updated_at?: Timestamp | Date;
};

const SCHEDULES_COL = "classroom_schedules";
const STUDENTS_COL  = "students";
const schedulesRef  = collection(firestore, SCHEDULES_COL);


export async function createSchedule(
  data: Omit<ClassroomSchedule, "id" | "enrolled_students" | "created_at" | "updated_at">
): Promise<string> {
  const docRef = await addDoc(schedulesRef, {
    ...data,
    enrolled_students: [],
    max_students: data.max_students ?? 40,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  return docRef.id;
}


export async function getAllSchedules(): Promise<ClassroomSchedule[]> {
  const snap = await getDocs(schedulesRef);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ClassroomSchedule));
}

export async function getScheduleById(id: string): Promise<ClassroomSchedule | null> {
  const snap = await getDoc(doc(firestore, SCHEDULES_COL, id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as ClassroomSchedule;
}

export function subscribeToSchedules(
  callback: (schedules: ClassroomSchedule[]) => void
): () => void {
  return onSnapshot(schedulesRef, (snap) => {
    const data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ClassroomSchedule));
    callback(data);
  });
}


export async function updateSchedule(
  id: string,
  data: Partial<Omit<ClassroomSchedule, "id" | "enrolled_students">>
): Promise<void> {
  await updateDoc(doc(firestore, SCHEDULES_COL, id), {
    ...data,
    updated_at: serverTimestamp(),
  });
}


export async function deleteSchedule(id: string): Promise<void> {
  await deleteDoc(doc(firestore, SCHEDULES_COL, id));
}

export async function enrollStudent(
  scheduleId: string,
  student: Omit<EnrolledStudent, "enrolledAt">
): Promise<void> {
  const scheduleDoc = doc(firestore, SCHEDULES_COL, scheduleId);
  const snap = await getDoc(scheduleDoc);
  if (!snap.exists()) throw new Error("Schedule not found.");

  const schedule = snap.data() as ClassroomSchedule;
  const alreadyEnrolled = schedule.enrolled_students.some((s) => s.uid === student.uid);
  if (alreadyEnrolled) throw new Error("Student is already enrolled in this schedule.");

  const maxStudents = schedule.max_students ?? 40;
  if (schedule.enrolled_students.length >= maxStudents) {
    throw new Error("This schedule has reached its maximum enrollment capacity.");
  }

  const newEntry: EnrolledStudent = { ...student, enrolledAt: new Date() };

  await updateDoc(scheduleDoc, {
    enrolled_students: arrayUnion(newEntry),
    updated_at: serverTimestamp(),
  });

  // 2. Add subject to the student's enrolled_subjects
  const studentDocRef = doc(firestore, STUDENTS_COL, student.uid);
  const enrolledSubjectEntry = {
    schedule_id:    scheduleId,
    subject_name:   schedule.subject_name,
    classroom_name: schedule.classroom_name,
    instructor:     schedule.instructor,
    schedule_type:  schedule.schedule_type,
    start_date:     schedule.start_date,
    end_date:       schedule.end_date,
    time_start:     schedule.time_start,
    time_end:       schedule.time_end,
    enrolled_at:    new Date(),
  };
  await updateDoc(studentDocRef, {
    enrolled_subjects: arrayUnion(enrolledSubjectEntry),
    updated_at: serverTimestamp(),
  });
}

export async function unenrollStudent(
  scheduleId: string,
  studentUid: string
): Promise<void> {
  const scheduleDoc = doc(firestore, SCHEDULES_COL, scheduleId);
  const snap = await getDoc(scheduleDoc);
  if (!snap.exists()) throw new Error("Schedule not found.");

  const schedule = snap.data() as ClassroomSchedule;
  const studentEntry = schedule.enrolled_students.find((s) => s.uid === studentUid);
  if (!studentEntry) throw new Error("Student is not enrolled in this schedule.");

  await updateDoc(scheduleDoc, {
    enrolled_students: arrayRemove(studentEntry),
    updated_at: serverTimestamp(),
  });

  const studentDocRef = doc(firestore, STUDENTS_COL, studentUid);
  const studentSnap = await getDoc(studentDocRef);
  if (studentSnap.exists()) {
    const studentData = studentSnap.data();
    const updatedSubjects = (studentData.enrolled_subjects ?? []).filter(
      (sub: any) => sub.schedule_id !== scheduleId
    );
    await updateDoc(studentDocRef, {
      enrolled_subjects: updatedSubjects,
      updated_at: serverTimestamp(),
    });
  }
}


export async function getSchedulesForStudent(
  studentUid: string
): Promise<ClassroomSchedule[]> {
  const all = await getAllSchedules();
  return all.filter((s) =>
    s.enrolled_students.some((e) => e.uid === studentUid)
  );
}

export async function backfillEnrolledSubjects(): Promise<void> {
  const schedules = await getAllSchedules();

  for (const schedule of schedules) {
    if (!schedule.id) continue;

    for (const enrolledStudent of schedule.enrolled_students) {
      const studentDocRef = doc(firestore, STUDENTS_COL, enrolledStudent.uid);
      const studentSnap   = await getDoc(studentDocRef);
      if (!studentSnap.exists()) {
        console.warn(`Student doc not found for uid: ${enrolledStudent.uid}`);
        continue;
      }

      const studentData      = studentSnap.data();
      const existingSubjects: any[] = studentData.enrolled_subjects ?? [];

      const alreadyHas = existingSubjects.some(
        (sub) => sub.schedule_id === schedule.id
      );
      if (alreadyHas) {
        console.log(`Already exists — skipping: ${enrolledStudent.displayName} → ${schedule.subject_name}`);
        continue;
      }

      const newSubjectEntry = {
        schedule_id:    schedule.id,
        subject_name:   schedule.subject_name,
        classroom_name: schedule.classroom_name,
        instructor:     schedule.instructor,
        schedule_type:  schedule.schedule_type,
        start_date:     schedule.start_date,
        end_date:       schedule.end_date,
        time_start:     schedule.time_start,
        time_end:       schedule.time_end,
        enrolled_at:    new Date(),
      };

      await updateDoc(studentDocRef, {
        enrolled_subjects: arrayUnion(newSubjectEntry),
        updated_at:        serverTimestamp(),
      });

      console.log(`Backfilled: ${enrolledStudent.displayName} → ${schedule.subject_name}`);
    }
  }

  console.log("Backfill complete.");
}