"use client";

import { useState, useMemo, useEffect } from "react";
import {
  Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Pagination, PaginationContent, PaginationItem,
  PaginationNext, PaginationPrevious,
} from "@/components/ui/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectGroup, SelectItem,
  SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Pencil, Trash, Clock, Search, BookOpen,
  CalendarDays, Users, FilterX, Loader2, CheckCircle2,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";

// ── Firestore service ─────────────────────────────────────────────────────────
import {
  Student,
  AttendanceRecord,
  AttendanceStatus,
  TimeLog,
  EnrolledSubject,
  ScheduleType,
  subscribeToStudents,
  subscribeToAttendance,
  updateStudent,
  deleteStudentDoc,
  saveAttendanceStatus,
  buildLogsByDate,
  summariseLogs,
} from "@/app/services/attendaceService";

import { backfillEnrolledSubjects } from "@/app/services/scheduleService";


const SCHEDULE_LABELS: Record<ScheduleType, string> = {
  MWF: "Mon · Wed · Fri",
  TTH: "Tue · Thu",
  FS:  "Fri · Sat",
};

const scheduleTypeColor: Record<ScheduleType, string> = {
  MWF: "bg-purple-100 text-purple-700 border-purple-200",
  TTH: "bg-amber-100 text-amber-700 border-amber-200",
  FS:  "bg-teal-100 text-teal-700 border-teal-200",
};

const statusColor: Record<AttendanceStatus, string> = {
  Present: "bg-green-100 text-green-700 border-green-200",
  Late:    "bg-yellow-100 text-yellow-700 border-yellow-200",
  Absent:  "bg-red-100 text-red-600 border-red-200",
};

const ITEMS_PER_PAGE = 10;


type EditForm = {
  full_name: string; year_level: string; section: string;
  contact: string;   address: string;    status: "Active" | "Inactive";
};

type SubjectOption = {
  schedule_id:    string;
  subject_name:   string;
  classroom_name: string;
  schedule_type:  ScheduleType;
  time_start:     string;
  time_end:       string;
};

type FlatRow = {
  student:         Student;
  subject:         EnrolledSubject;
  selectedDateLog: TimeLog | null;
  attDocId:        string | null;
};


const toDateISO = (d: Date) => d.toISOString().split("T")[0];


const EditDialog: React.FC<{
  open: boolean; student: Student | null;
  onClose: () => void; onSave: (id: string, data: EditForm) => Promise<void>;
}> = ({ open, student, onClose, onSave }) => {
  const [form, setForm] = useState<EditForm>({
    full_name: "", year_level: "", section: "",
    contact: "", address: "", status: "Active",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (student) setForm({
      full_name: student.full_name, year_level: student.year_level,
      section:   student.section,   contact:    student.contact,
      address:   student.address,   status:     student.status ?? "Active",
    });
  }, [student]);

  if (!student) return null;
  const setField = (k: keyof EditForm, v: string) =>
    setForm((p) => ({ ...p, [k]: v }));

  const handleSave = async () => {
    setSaving(true);
    await onSave(student.id!, form);
    setSaving(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Student</DialogTitle>
          <DialogDescription>{student.full_name} · {student.student_id}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <div className="sm:col-span-2">
            <Label>Full Name</Label>
            <Input value={form.full_name} onChange={(e) => setField("full_name", e.target.value)} />
          </div>
          <div>
            <Label>Year Level</Label>
            <Select value={form.year_level} onValueChange={(v) => setField("year_level", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["1st Year","2nd Year","3rd Year","4th Year"].map((y) => (
                  <SelectItem key={y} value={y}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Section</Label>
            <Select value={form.section} onValueChange={(v) => setField("section", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["Section A","Section B","Section C","Section D"].map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Contact</Label>
            <Input value={form.contact} onChange={(e) => setField("contact", e.target.value)} />
          </div>
          <div>
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(v) => setField("status", v as "Active" | "Inactive")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label>Address</Label>
            <Input value={form.address} onChange={(e) => setField("address", e.target.value)} />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            className="bg-blue-500 hover:bg-blue-600 text-white"
            onClick={handleSave}
            disabled={saving}
          >
            {saving
              ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</>
              : "Save Changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};


const AttendanceHistoryDialog: React.FC<{
  open:       boolean;
  student:    Student | null;
  scheduleId: string | null;
  allRecords: AttendanceRecord[];
  onClose:    () => void;
}> = ({ open, student, scheduleId, allRecords, onClose }) => {
  if (!student) return null;

  const studentDocs = allRecords.filter(
    (r) =>
      r.student_doc_id === student.id &&
      (!scheduleId || r.schedule_id === scheduleId)
  );

  type FlatLog = TimeLog & {
    subject_name:   string;
    classroom_name: string;
    schedule_type:  ScheduleType;
  };

  const flatLogs: FlatLog[] = studentDocs
    .flatMap((doc) =>
      doc.time_logs.map((log) => ({
        ...log,
        subject_name:   doc.subject_name,
        classroom_name: doc.classroom_name,
        schedule_type:  doc.schedule_type,
      }))
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const subjectLabel = scheduleId ? studentDocs[0]?.subject_name ?? scheduleId : null;
  const summary      = summariseLogs(flatLogs);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-500" />Attendance History
          </DialogTitle>
          <DialogDescription>
            {student.full_name} · {student.student_id}
            {subjectLabel && <span> · {subjectLabel}</span>}
          </DialogDescription>
        </DialogHeader>

        {flatLogs.length > 0 && (
          <div className="flex gap-2 flex-wrap text-xs font-medium pb-2 border-b border-gray-100">
            <span className="flex items-center gap-1 text-gray-500">
              <Users className="w-3.5 h-3.5" />{summary.total} sessions
            </span>
            <span className="bg-green-100 text-green-700 border border-green-200 px-2 py-0.5 rounded-full">
              {summary.present} present
            </span>
            <span className="bg-yellow-100 text-yellow-700 border border-yellow-200 px-2 py-0.5 rounded-full">
              {summary.late} late
            </span>
            <span className="bg-red-100 text-red-600 border border-red-200 px-2 py-0.5 rounded-full">
              {summary.absent} absent
            </span>
          </div>
        )}

        {flatLogs.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No attendance records found.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Date</TableHead>
                <TableHead className="text-xs">Subject</TableHead>
                <TableHead className="text-xs">Sched</TableHead>
                <TableHead className="text-xs">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {flatLogs.map((log, i) => (
                <TableRow key={`${log.date}-${i}`}>
                  <TableCell className="text-xs">
                    {new Date(log.date).toLocaleDateString("en-PH", {
                      month: "short", day: "numeric", year: "numeric",
                    })}
                  </TableCell>
                  <TableCell className="text-xs font-medium">
                    <p>{log.subject_name}</p>
                    <p className="text-[10px] text-muted-foreground">{log.classroom_name}</p>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] px-1.5 py-0 ${scheduleTypeColor[log.schedule_type]}`}
                    >
                      {log.schedule_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${statusColor[log.attendanceStatus]}`}
                    >
                      {log.attendanceStatus}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  );
};


const AttStatusCell: React.FC<{
  currentLog:   TimeLog | null;
  attDocId:     string | null;
  student:      Student;
  subject:      EnrolledSubject;
  selectedDate: string;
}> = ({ currentLog, attDocId, student, subject, selectedDate }) => {
  const [selected, setSelected] = useState<AttendanceStatus>(
    currentLog?.attendanceStatus ?? "Present"
  );
  const [saving, setSaving] = useState(false);
  const [saved,  setSaved]  = useState(false);

  useEffect(() => {
    setSelected(currentLog?.attendanceStatus ?? "Present");
    setSaved(false);
  }, [currentLog?.attendanceStatus, selectedDate]);

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await saveAttendanceStatus({
        student_doc_id:   student.id!,
        student_id:       student.student_id,
        student_name:     student.full_name,
        schedule_id:      subject.schedule_id,
        date:             selectedDate,
        attendanceStatus: selected,
        attDocId,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      console.error("[AttStatusCell] save error:", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5 min-w-[130px]">
      <Select
        value={selected}
        onValueChange={(v) => { setSelected(v as AttendanceStatus); setSaved(false); }}
        disabled={saving}
      >
        <SelectTrigger
          className={`h-7 text-xs px-2 border rounded-md font-medium ${statusColor[selected]}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Present">
            <span className="text-green-700 font-medium">Present</span>
          </SelectItem>
          <SelectItem value="Late">
            <span className="text-yellow-700 font-medium">Late</span>
          </SelectItem>
          <SelectItem value="Absent">
            <span className="text-red-600 font-medium">Absent</span>
          </SelectItem>
        </SelectContent>
      </Select>

      <Button
        size="sm"
        disabled={saving || saved}
        onClick={handleSubmit}
        className={`h-6 text-[10px] px-2 font-semibold transition-all duration-300 ${
          saved
            ? "bg-green-500 hover:bg-green-500 text-white"
            : "bg-blue-500 hover:bg-blue-600 text-white"
        }`}
      >
        {saving ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : saved ? (
          <><CheckCircle2 className="w-3 h-3 mr-1" />Saved</>
        ) : (
          "Submit"
        )}
      </Button>
    </div>
  );
};


const AttendanceMonitoring: React.FC = () => {

  const [students,   setStudents]   = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loadingS,   setLoadingS]   = useState(true);
  const [loadingA,   setLoadingA]   = useState(true);

  const [backfilling,  setBackfilling]  = useState(false);
  const [backfillDone, setBackfillDone] = useState(false);

  const handleBackfill = async () => {
    if (!window.confirm(
      "This will sync all enrolled students into their student documents.\n\nRun backfill now?"
    )) return;
    setBackfilling(true);
    try {
      await backfillEnrolledSubjects();
      setBackfillDone(true);
      alert("✅ Backfill complete! Check the browser console for details. You can now remove this button.");
    } catch (err) {
      console.error("Backfill error:", err);
      alert("❌ Backfill failed. Check the browser console for details.");
    } finally {
      setBackfilling(false);
    }
  };
  // ── End backfill ────────────────────────────────────────────────────────────

  useEffect(() => {
    const unsubS = subscribeToStudents((d)   => { setStudents(d);   setLoadingS(false); });
    const unsubA = subscribeToAttendance((d) => { setAttendance(d); setLoadingA(false); });
    return () => { unsubS(); unsubA(); };
  }, []);

  const loading = loadingS || loadingA;

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const selectedDateISO = toDateISO(selectedDate);

  const [filterScheduleId, setFilterScheduleId] = useState("all");
  const [filterSchedType,  setFilterSchedType]  = useState("all");
  const [filterClassroom,  setFilterClassroom]  = useState("all");
  const [searchTerm,       setSearchTerm]       = useState("");
  const [currentPage,      setCurrentPage]      = useState(1);

  const [editOpen,      setEditOpen]      = useState(false);
  const [editStudent,   setEditStudent]   = useState<Student | null>(null);
  const [histOpen,      setHistOpen]      = useState(false);
  const [histStudent,   setHistStudent]   = useState<Student | null>(null);
  const [histSubjectId, setHistSubjectId] = useState<string | null>(null);

  const subjectOptions = useMemo<SubjectOption[]>(() => {
    const seen = new Map<string, SubjectOption>();
    for (const s of students)
      for (const sub of s.enrolled_subjects)
        if (!seen.has(sub.schedule_id))
          seen.set(sub.schedule_id, {
            schedule_id:    sub.schedule_id,
            subject_name:   sub.subject_name,
            classroom_name: sub.classroom_name,
            schedule_type:  sub.schedule_type,
            time_start:     sub.time_start,
            time_end:       sub.time_end,
          });
    return [...seen.values()].sort((a, b) => a.subject_name.localeCompare(b.subject_name));
  }, [students]);

  const allClassrooms = useMemo(() => {
    const s = new Set<string>();
    students.forEach((st) => st.enrolled_subjects.forEach((sub) => s.add(sub.classroom_name)));
    return [...s].sort();
  }, [students]);

  const activeSubjectFilter = useMemo(
    () => subjectOptions.find((o) => o.schedule_id === filterScheduleId) ?? null,
    [subjectOptions, filterScheduleId]
  );

  const dateLogLookup = useMemo(() => {
    const map = new Map<string, Map<string, { log: TimeLog | null; attDocId: string }>>();
    for (const rec of attendance) {
      let inner = map.get(rec.student_doc_id);
      if (!inner) { inner = new Map(); map.set(rec.student_doc_id, inner); }
      const logsMap = buildLogsByDate(rec);
      inner.set(rec.schedule_id, {
        log:      logsMap.get(selectedDateISO) ?? null,
        attDocId: rec.id!,
      });
    }
    return map;
  }, [attendance, selectedDateISO]);

  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    for (const student of students) {
      for (const subject of student.enrolled_subjects) {
        if (filterScheduleId !== "all" && subject.schedule_id    !== filterScheduleId) continue;
        if (filterClassroom  !== "all" && subject.classroom_name !== filterClassroom)  continue;
        if (filterSchedType  !== "all" && subject.schedule_type  !== filterSchedType)  continue;
        if (searchTerm) {
          const t = searchTerm.toLowerCase();
          if (
            !student.full_name.toLowerCase().includes(t) &&
            !student.student_id.toLowerCase().includes(t)
          ) continue;
        }
        const entry           = dateLogLookup.get(student.id ?? "")?.get(subject.schedule_id);
        const selectedDateLog = entry?.log      ?? null;
        const attDocId        = entry?.attDocId ?? null;
        rows.push({ student, subject, selectedDateLog, attDocId });
      }
    }
    return rows.sort(
      (a, b) =>
        a.student.full_name.localeCompare(b.student.full_name) ||
        a.subject.subject_name.localeCompare(b.subject.subject_name)
    );
  }, [students, dateLogLookup, filterScheduleId, filterClassroom, filterSchedType, searchTerm]);

  const totalPages  = Math.max(1, Math.ceil(flatRows.length / ITEMS_PER_PAGE));
  const startIndex  = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentData = flatRows.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const stats = useMemo(() => {
    if (filterScheduleId === "all") return null;
    const present = flatRows.filter((r) => r.selectedDateLog?.attendanceStatus === "Present").length;
    const late    = flatRows.filter((r) => r.selectedDateLog?.attendanceStatus === "Late").length;
    const absent  = flatRows.length - present - late;
    return { total: flatRows.length, present, late, absent };
  }, [flatRows, filterScheduleId]);

  const hasFilter =
    filterScheduleId !== "all" || filterClassroom !== "all" || filterSchedType !== "all";

  const handleClear = () => {
    setFilterScheduleId("all"); setFilterClassroom("all");
    setFilterSchedType("all");  setSearchTerm("");  setCurrentPage(1);
  };

  return (
    <div className="w-full px-4 py-4 space-y-4">

      {/* ── TEMPORARY: Backfill Banner — remove after running once ── */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200">
        <div>
          <p className="text-sm font-semibold text-amber-800">⚠️ One-Time Data Sync Required</p>
          <p className="text-xs text-amber-700 mt-0.5">
            Click the button to sync existing enrolled students into their student documents.
            Remove this banner after running successfully.
          </p>
        </div>
        <Button
          onClick={handleBackfill}
          disabled={backfilling || backfillDone}
          className={`shrink-0 text-xs font-semibold ${
            backfillDone
              ? "bg-green-500 hover:bg-green-500 text-white"
              : "bg-amber-500 hover:bg-amber-600 text-white"
          }`}
        >
          {backfilling ? (
            <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Running...</>
          ) : backfillDone ? (
            <><CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />Done!</>
          ) : (
            "Run Backfill"
          )}
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-500" />
              Attendance Monitoring
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
            </CardTitle>
            {hasFilter && (
              <button
                onClick={handleClear}
                className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-600"
              >
                <FilterX className="w-3.5 h-3.5" /> Clear Filters
              </button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">Subject / Schedule</label>
              <Select value={filterScheduleId} onValueChange={(v) => { setFilterScheduleId(v); setCurrentPage(1); }}>
                <SelectTrigger><SelectValue placeholder="All Subjects" /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Subjects</SelectLabel>
                    <SelectItem value="all">All Subjects</SelectItem>
                    {subjectOptions.map((o) => (
                      <SelectItem key={o.schedule_id} value={o.schedule_id}>
                        <div className="flex flex-col">
                          <span className="font-medium">{o.subject_name}</span>
                          <span className="text-xs text-muted-foreground">
                            {o.schedule_type} · {o.classroom_name} · {o.time_start}–{o.time_end}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">Classroom</label>
              <Select value={filterClassroom} onValueChange={(v) => { setFilterClassroom(v); setCurrentPage(1); }}>
                <SelectTrigger><SelectValue placeholder="All Classrooms" /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Classroom</SelectLabel>
                    <SelectItem value="all">All Classrooms</SelectItem>
                    {allClassrooms.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">Schedule Type</label>
              <Select value={filterSchedType} onValueChange={(v) => { setFilterSchedType(v); setCurrentPage(1); }}>
                <SelectTrigger><SelectValue placeholder="All Types" /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Schedule Type</SelectLabel>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="MWF">MWF – Mon · Wed · Fri</SelectItem>
                    <SelectItem value="TTH">TTH – Tue · Thu</SelectItem>
                    <SelectItem value="FS">FS – Fri · Sat</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">Search Student</label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Name or Student ID..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {activeSubjectFilter && (
        <div className="flex flex-wrap items-center gap-4 px-4 py-3 rounded-lg bg-blue-50 border border-blue-100">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-500" />
            <span className="text-sm font-semibold text-blue-800">{activeSubjectFilter.subject_name}</span>
          </div>
          <span className="text-xs text-blue-700 font-medium">{activeSubjectFilter.classroom_name}</span>
          <Badge variant="outline" className={`text-[10px] font-semibold ${scheduleTypeColor[activeSubjectFilter.schedule_type]}`}>
            {activeSubjectFilter.schedule_type} · {SCHEDULE_LABELS[activeSubjectFilter.schedule_type]}
          </Badge>
          <div className="flex items-center gap-1 text-xs text-blue-700">
            <Clock className="w-3.5 h-3.5" />
            {activeSubjectFilter.time_start} – {activeSubjectFilter.time_end}
          </div>
          {stats && (
            <div className="ml-auto flex gap-2 text-xs font-medium flex-wrap">
              <span className="flex items-center gap-1 text-gray-600">
                <Users className="w-3.5 h-3.5" />{stats.total} enrolled
              </span>
              <span className="bg-green-100 text-green-700 border border-green-200 px-2 py-0.5 rounded-full">
                {stats.present} present
              </span>
              <span className="bg-yellow-100 text-yellow-700 border border-yellow-200 px-2 py-0.5 rounded-full">
                {stats.late} late
              </span>
              <span className="bg-red-100 text-red-600 border border-red-200 px-2 py-0.5 rounded-full">
                {stats.absent} absent
              </span>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
        <span>
          {flatRows.length} row{flatRows.length !== 1 ? "s" : ""}
          {filterScheduleId !== "all" ? " (1 row = 1 student in this subject)" : " (1 row = 1 student × subject)"}
        </span>
        <span className="text-[11px] italic flex items-center gap-1">
          <CalendarDays className="w-3 h-3" />
          Viewing: <strong className="ml-1">{format(selectedDate, "MMM d, yyyy")}</strong>
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="rounded-md border border-gray-100 w-full overflow-x-auto">
            <Table className="w-full min-w-[820px]">
              <TableHeader>
                <TableRow className="bg-gray-50">
                  <TableHead className="w-[3%]  text-xs">#</TableHead>
                  <TableHead className="w-[10%] text-xs">Student ID</TableHead>
                  <TableHead className="w-[17%] text-xs">Full Name</TableHead>
                  <TableHead className="w-[9%]  text-xs">Year / Section</TableHead>
                  <TableHead className="w-[7%]  text-xs">Status</TableHead>
                  <TableHead className="w-[14%] text-xs">Subject</TableHead>
                  <TableHead className="w-[9%]  text-xs">Schedule</TableHead>

                  <TableHead className="w-[13%] text-xs">
                    <Popover>
                      <PopoverTrigger asChild>
                        <button className="flex items-center gap-1.5 group">
                          <CalendarDays className="w-3.5 h-3.5 text-blue-500" />
                          <span className="font-semibold text-blue-600 group-hover:underline whitespace-nowrap">
                            {format(selectedDate, "MMM d, yyyy")}
                          </span>
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={selectedDate}
                          onSelect={(d) => { if (d) { setSelectedDate(d); setCurrentPage(1); } }}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </TableHead>

                  <TableHead className="w-[15%] text-xs">Att. Status</TableHead>
                  <TableHead className="w-[6%]  text-xs text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center py-16">
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-sm">Loading attendance data...</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : currentData.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center text-sm text-muted-foreground py-12">
                      {hasFilter ? "No records match the selected filters." : "No students or attendance records found."}
                    </TableCell>
                  </TableRow>
                ) : (
                  currentData.map(({ student, subject, selectedDateLog, attDocId }, idx) => (
                    <TableRow
                      key={`${student.id}-${subject.schedule_id}`}
                      className="align-middle hover:bg-gray-50 transition-colors"
                    >
                      <TableCell className="text-xs text-muted-foreground">
                        {startIndex + idx + 1}
                      </TableCell>

                      <TableCell className="text-xs font-mono">{student.student_id}</TableCell>

                      <TableCell>
                        <p className="text-sm font-medium leading-tight truncate">{student.full_name}</p>
                        <p className="text-xs text-muted-foreground">{student.gender}</p>
                      </TableCell>

                      <TableCell className="text-xs">
                        <p>{student.year_level}</p>
                        <p className="text-muted-foreground">{student.section}</p>
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            (student.status ?? "Active") === "Active"
                              ? "text-[10px] bg-green-100 text-green-700 border-green-200"
                              : "text-[10px] bg-gray-100 text-gray-500 border-gray-200"
                          }
                        >
                          {student.status ?? "Active"}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        <p className="text-xs font-semibold truncate">{subject.subject_name}</p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {subject.classroom_name} · {subject.instructor}
                        </p>
                      </TableCell>

                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] px-1.5 py-0 font-semibold ${scheduleTypeColor[subject.schedule_type]}`}
                        >
                          {subject.schedule_type}
                        </Badge>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {subject.time_start}–{subject.time_end}
                        </p>
                      </TableCell>

                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1 text-gray-700">
                          <CalendarDays className="w-3 h-3 text-gray-400 flex-shrink-0" />
                          <span className="font-medium whitespace-nowrap">
                            {format(selectedDate, "MMM d, yyyy")}
                          </span>
                        </div>
                        {selectedDateLog && (
                          <p className="text-[10px] text-green-600 mt-0.5">Record exists</p>
                        )}
                      </TableCell>

                      <TableCell>
                        <AttStatusCell
                          currentLog={selectedDateLog}
                          attDocId={attDocId}
                          student={student}
                          subject={subject}
                          selectedDate={selectedDateISO}
                        />
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2 justify-center">
                          <button
                            title="View attendance history"
                            onClick={() => {
                              setHistStudent(student);
                              setHistSubjectId(subject.schedule_id);
                              setHistOpen(true);
                            }}
                            className="text-gray-400 hover:text-blue-500 transition-colors"
                          >
                            <Clock className="w-4 h-4" />
                          </button>
                          <button
                            title="Edit student"
                            onClick={() => { setEditStudent(student); setEditOpen(true); }}
                            className="text-gray-400 hover:text-blue-500 transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            title="Delete student"
                            onClick={async () => {
                              if (!window.confirm(`Delete ${student.full_name}?`)) return;
                              await deleteStudentDoc(student.id!);
                            }}
                            className="text-gray-400 hover:text-red-500 transition-colors"
                          >
                            <Trash className="w-4 h-4" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between flex-wrap gap-2 px-4 py-3 border-t border-gray-100">
            <p className="text-xs text-muted-foreground">
              Showing {flatRows.length === 0 ? 0 : startIndex + 1}–
              {Math.min(startIndex + ITEMS_PER_PAGE, flatRows.length)} of {flatRows.length} rows
            </p>
            <Pagination>
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className={currentPage === 1 ? "pointer-events-none opacity-40" : "cursor-pointer"}
                  />
                </PaginationItem>
                <PaginationItem className="px-3 py-1 text-sm font-medium">
                  Page {currentPage} of {totalPages}
                </PaginationItem>
                <PaginationItem>
                  <PaginationNext
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className={currentPage === totalPages ? "pointer-events-none opacity-40" : "cursor-pointer"}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </CardContent>
      </Card>

      {/* Dialogs */}
      <EditDialog
        open={editOpen} student={editStudent}
        onClose={() => setEditOpen(false)}
        onSave={async (id, data) => { await updateStudent(id, data); }}
      />
      <AttendanceHistoryDialog
        open={histOpen} student={histStudent}
        scheduleId={histSubjectId} allRecords={attendance}
        onClose={() => setHistOpen(false)}
      />
    </div>
  );
};

export default AttendanceMonitoring;