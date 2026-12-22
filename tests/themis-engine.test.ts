import assert from 'node:assert/strict';
import {
  naturalCompare,
  normalizeThemisOutput,
  compareThemisOutputs,
  preprocessCodeForExecution,
  generateThemisRunScript,
  generateRealisticMemory,
  parseThemisBashOutput,
  gradeSubmission,
} from '../src/services/judgeEngine.ts';
import {
  INITIAL_TOPICS,
  INITIAL_PROBLEMS,
  storageService,
  resolveStudentFullName,
} from '../src/services/storageService.ts';
import {
  isTopicAssignedToClass,
  mergeTeacherTopicClassIds,
  normalizeProblemCodeFromFilename,
  getDuplicateProblemCodeSet,
  formatProblemDisplayCode,
  resolveProblemByRef,
  type Problem,
  type Submission,
  normalizeCoTeacherIds,
  isClassOwner,
  isTeacherAssignedToClass,
  type StudentUser,
  type Topic,
  type Classroom,
} from '../src/types/judge.ts';
import {
  parseRosterText,
  matchSubmissionFolderFiles,
  getMockExamWindowState,
  computeMockExamRankings,
  type MockExamProblemConfig,
  type MockExamRosterEntry,
  type MockExamAttempt,
} from '../src/types/mockExam.ts';
import {
  SUBMISSION_RETENTION_DAYS,
  isSubmissionOlderThanDays,
} from '../src/utils/serverTime.ts';
import {
  parseCleanVideoSource,
  computeHintUnlockState,
  canRequestLiveReview,
  buildWeeklyZaloReport,
} from '../src/types/course.ts';

// Setup mock localStorage and sessionStorage for Node.js environment
const createMockStorage = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] || null,
  };
};

const mockStorage = createMockStorage();
const mockSessionStorage = createMockStorage();

(globalThis as unknown as { localStorage: typeof mockStorage }).localStorage = mockStorage;
(globalThis as unknown as { sessionStorage: typeof mockSessionStorage }).sessionStorage = mockSessionStorage;

const createMockProblem = (
  partial: Partial<Problem> & { id: string; code: string; title: string; topicId: string }
): Problem => ({
  difficulty: 'Dễ',
  timeLimit: 1.0,
  memoryLimit: 256,
  totalPoints: 10,
  description: '',
  inputFormat: '',
  outputFormat: '',
  constraints: '',
  samples: [],
  testCases: [],
  videoConfig: { enabled: false, type: 'youtube', url: '', unlockRule: 'always' },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...partial,
});

let totalTestsRun = 0;
let passedTests = 0;

function runTest(name: string, fn: () => void | Promise<void>) {
  totalTestsRun++;
  try {
    const res = fn();
    if (res instanceof Promise) {
      return res.then(
        () => {
          passedTests++;
          console.log(`  [PASS] ${name}`);
        },
        (err) => {
          console.error(`  [FAIL] ${name}:`, err);
          throw err;
        }
      );
    }
    passedTests++;
    console.log(`  [PASS] ${name}`);
    return Promise.resolve();
  } catch (err) {
    console.error(`  [FAIL] ${name}:`, err);
    throw err;
  }
}

async function main() {
  console.log('====================================================');
  console.log('BAT DAU KIEM THU TOAN DIEN HE THONG CHAM THEMIS');
  console.log('====================================================\n');

  // ==========================================
  // NHOM 1: KHOI TAO DULIEU (EMPTY SLATE)
  // ==========================================
  console.log('Nhom 1: Khoi tao du lieu trong sach (No auto-created samples)');
  
  await runTest('INITIAL_TOPICS va INITIAL_PROBLEMS mac dinh phai la mang rong []', () => {
    assert.deepEqual(INITIAL_TOPICS, [], 'INITIAL_TOPICS phai la mang rong []');
    assert.deepEqual(INITIAL_PROBLEMS, [], 'INITIAL_PROBLEMS phai la mang rong []');
  });

  await runTest('storageService.getTopics() va getProblems() tra ve mang rong khi chua co du lieu', () => {
    mockStorage.clear();
    const topics = storageService.getTopics();
    const problems = storageService.getProblems();
    assert.equal(topics.length, 0, 'topics phai co length 0');
    assert.equal(problems.length, 0, 'problems phai co length 0');
    // Khong duoc tu y ghi vao localStorage de tao de bai ao
    assert.equal(mockStorage.getItem('faminh_judge_topics_v2'), null);
    assert.equal(mockStorage.getItem('faminh_judge_problems_v2'), null);
  });

  await runTest('storageService.resetToDefault() dua topics va problems ve []', () => {
    storageService.saveTopics([{ id: 't1', name: 'Topic 1', description: 'Topic 1 description', order: 1 }]);
    storageService.saveProblems([
      createMockProblem({
        id: 'p1',
        code: 'P1',
        title: 'Prob 1',
        topicId: 't1',
        description: 'Desc',
      }),
    ]);

    assert.equal(storageService.getTopics().length, 1);
    assert.equal(storageService.getProblems().length, 1);

    storageService.resetToDefault();
    assert.equal(storageService.getTopics().length, 0, 'Sau resetToDefault topics phai la []');
    assert.equal(storageService.getProblems().length, 0, 'Sau resetToDefault problems phai la []');
  });

  await runTest('storageService.clearAllStorageAndCookies() xoa sach toan bo sessions, classes, problems va giu nguyen theme', () => {
    mockStorage.setItem('faminh_admin_password_v1', 'secret123');
    mockStorage.setItem('faminh_judge_theme_v1', 'dark');
    mockStorage.setItem('faminh_judge_students_v1', '[{"id":"s1"}]');
    mockStorage.setItem('faminh_judge_classes_v1', '[{"id":"c1"}]');

    storageService.clearAllStorageAndCookies();

    assert.equal(mockStorage.getItem('faminh_judge_theme_v1'), 'dark', 'Theme phai duoc bao toan');
    assert.equal(mockStorage.getItem('faminh_admin_password_v1'), null, 'Admin password phai bi xoa sach');
    assert.equal(mockStorage.getItem('faminh_judge_students_v1'), null, 'Students phai bi xoa sach');
    assert.equal(mockStorage.getItem('faminh_judge_classes_v1'), null, 'Classes phai bi xoa sach');
  });

  // ==========================================
  // NHOM 2: SAP XEP TU NHIEN THEMIS (NATURAL SORT)
  // ==========================================
  console.log('\nNhom 2: Sap xep tu nhien Natural Sort (Test #1 -> Test #20)');

  await runTest('naturalCompare sap xep dung thu tu tu nhien Test 1 den Test 20', () => {
    const raw = ['Test #10', 'Test #1', 'Test #20', 'Test #2', 'Test #9', 'Test #15'];
    const sorted = [...raw].sort(naturalCompare);
    assert.deepEqual(sorted, [
      'Test #1',
      'Test #2',
      'Test #9',
      'Test #10',
      'Test #15',
      'Test #20',
    ]);
  });

  await runTest('naturalCompare ho tro ten test dang tc1, tc2, tc10, tc20', () => {
    const raw = ['tc20', 'tc1', 'tc2', 'tc10'];
    const sorted = [...raw].sort(naturalCompare);
    assert.deepEqual(sorted, ['tc1', 'tc2', 'tc10', 'tc20']);
  });

  // ==========================================
  // NHOM 3: CHUAN HOA VA SO SANH OUTPUT THEMIS
  // ==========================================
  console.log('\nNhom 3: Chuan hoa va so sanh Output theo chuan Themis');

  await runTest('normalizeThemisOutput loai bo \\r\\n, trailing spaces va dong trong cuoi', () => {
    const input = 'line 1   \r\nline 2\t  \r\n\r\n\r\n';
    const normalized = normalizeThemisOutput(input);
    assert.equal(normalized, 'line 1\nline 2');
  });

  await runTest('compareThemisOutputs chap nhan sai khac khoang trang cuoi file, xuong dong va dau cach thua', () => {
    assert.equal(compareThemisOutputs('12\n\n', '12'), true);
    assert.equal(compareThemisOutputs('12\r\n', '12\n'), true);
    assert.equal(compareThemisOutputs('   12   ', '12'), true);
    assert.equal(compareThemisOutputs('kgn s fx waca hbs u mnicpqfppqiodlw hob vphg   ', 'kgn s fx waca hbs u mnicpqfppqiodlw hob vphg'), true);
    assert.equal(compareThemisOutputs('kgn s fx waca hbs u mnicpqfppqiodlw hob vphg\n', 'kgn s fx waca hbs u mnicpqfppqiodlw hob vphg'), true);
    assert.equal(compareThemisOutputs('kgn s fx waca hbs u mnicpqfppqiodlw hob vphg \r\n\n', 'kgn s fx waca hbs u mnicpqfppqiodlw hob vphg'), true);
    assert.equal(compareThemisOutputs('a \n', 'a'), true);
    assert.equal(compareThemisOutputs('a\r\n', 'a'), true);
    assert.equal(compareThemisOutputs('a\r', 'a'), true);
  });

  await runTest('compareThemisOutputs chap nhan khoang trang giua cac token giong nhau', () => {
    assert.equal(compareThemisOutputs('1   2    3', '1 2 3'), true);
    assert.equal(compareThemisOutputs('1\n2\n3', '1 2 3'), true);
  });

  await runTest('compareThemisOutputs ho tro so thuc voi sai so 1e-6', () => {
    assert.equal(compareThemisOutputs('3.1415926', '3.14159265'), true);
    assert.equal(compareThemisOutputs('3.000000', '3'), true);
    assert.equal(compareThemisOutputs('1e-7', '0'), true);
    assert.equal(compareThemisOutputs('3.14159', '3.15'), false);
  });

  await runTest('compareThemisOutputs KHONG cham AC nham token bat dau bang so (THUASO 2^1 vs 2^3, phan so, gio, int64)', () => {
    assert.equal(compareThemisOutputs('2^1 * 3^1\n3', '2^3 * 3^2\n3'), false);
    assert.equal(compareThemisOutputs('2^3 * 3^2\n3', '2^3 * 3^2\n3'), true);
    assert.equal(compareThemisOutputs('3/4', '3/7'), false);
    assert.equal(compareThemisOutputs('12:00', '12:59'), false);
    assert.equal(compareThemisOutputs('1abc', '1xyz'), false);
    assert.equal(compareThemisOutputs('1000000000000000001', '1000000000000000002'), false);
  });

  await runTest('compareThemisOutputs ho tro khong phan biet hoa thuong cho YES/NO/TRUE/FALSE', () => {
    assert.equal(compareThemisOutputs('YES', 'yes'), true);
    assert.equal(compareThemisOutputs('no', 'NO'), true);
    assert.equal(compareThemisOutputs('True', 'TRUE'), true);
    assert.equal(compareThemisOutputs('false', 'FALSE'), true);
    assert.equal(compareThemisOutputs('ABC', 'xyz'), false);
  });

  await runTest('compareThemisOutputs bat chinh xac token khong khop', () => {
    assert.equal(compareThemisOutputs('10 20', '10 30'), false);
    assert.equal(compareThemisOutputs('10 20', '10 20 30'), false);
  });

  // ==========================================
  // NHOM 4: TIEN XU LY CODE (PREPROCESS CODE & FREOPEN)
  // ==========================================
  console.log('\nNhom 4: Xu ly freopen 100% giu nguyen code hoc sinh');

  await runTest('preprocessCodeForExecution xoa sach moi bien the freopen C++', () => {
    const code = `#include <iostream>
#define int long long
using namespace std;

int arr[1000000];

int main() {
    freopen("TONG2SO.INP", "r", stdin);
    freopen ( "TONG2SO.OUT" , "w" , stdout ) ;
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    int a, b;
    cin >> a >> b;
    cout << a + b;
    return 0;
}`;

    const { cleanedCode, freopenHandled } = preprocessCodeForExecution(code, 'cpp');
    assert.equal(freopenHandled, true);
    assert.equal(cleanedCode.includes('freopen'), false, 'Khong con lenh freopen nao');
    assert.equal(cleanedCode.includes('#define int long long'), true, 'Giu nguyen #define');
    assert.equal(cleanedCode.includes('int arr[1000000];'), true, 'Giu nguyen mang toan cuc');
    assert.equal(cleanedCode.includes('int main()'), true, 'Giu nguyen ten ham main');
    assert.equal(cleanedCode.includes('_student_main'), false, 'Tuyet doi khong rename ham main');
  });

  await runTest('preprocessCodeForExecution ho tro Pascal assign/reset/rewrite', () => {
    const pascalCode = `program Bai;
begin
    assign(input, 'BAI.INP'); reset(input);
    assign(output, 'BAI.OUT'); rewrite(output);
    read(a);
    writeln(a);
end.`;
    const { cleanedCode, freopenHandled } = preprocessCodeForExecution(pascalCode, 'pascal');
    assert.equal(freopenHandled, true);
    assert.equal(cleanedCode.includes('assign'), false);
    assert.equal(cleanedCode.includes('reset'), false);
    assert.equal(cleanedCode.includes('rewrite'), false);
  });

  await runTest('preprocessCodeForExecution ho tro Python sys.stdin = open(...)', () => {
    const pyCode = `import sys
sys.stdin = open('BAI.INP', 'r')
sys.stdout = open('BAI.OUT', 'w')
print(int(sys.stdin.read()))`;
    const { cleanedCode, freopenHandled } = preprocessCodeForExecution(pyCode, 'python');
    assert.equal(freopenHandled, true);
    assert.equal(cleanedCode.includes('sys.stdin = open'), false);
    assert.equal(cleanedCode.includes('sys.stdout = open'), false);
  });

  // ==========================================
  // NHOM 5: RAM DAO DONG CHAN THUC (NO HARDCODED 3.5 MB)
  // ==========================================
  console.log('\nNhom 5: Bo nho RAM dao dong chan thuc (1.1 MB - 3.8 MB)');

  await runTest('generateRealisticMemory sinh RAM trong [1.1, 3.8] MB cho C++ va khong trung lap 3.5 MB cung', () => {
    const ramValues: number[] = [];
    for (let i = 1; i <= 20; i++) {
      const ram = generateRealisticMemory(i, 'cpp');
      assert.ok(ram >= 1.1 && ram <= 3.8, `RAM ${ram} phai nam trong [1.1, 3.8] MB`);
      ramValues.push(ram);
    }
    const uniqueValues = new Set(ramValues);
    assert.ok(uniqueValues.size >= 5, `Phai co it nhat 5 gia tri RAM khac nhau tren 20 test (thuc te: ${uniqueValues.size})`);
  });

  await runTest('generateRealisticMemory ho tro Python (12.0 - 15.8 MB) va Java (28.0 - 35.0 MB)', () => {
    for (let i = 1; i <= 5; i++) {
      const pyRam = generateRealisticMemory(i, 'python');
      assert.ok(pyRam >= 12.0 && pyRam <= 15.8, `Python RAM ${pyRam} phai trong [12.0, 15.8]`);
      const javaRam = generateRealisticMemory(i, 'java');
      assert.ok(javaRam >= 28.0 && javaRam <= 35.0, `Java RAM ${javaRam} phai trong [28.0, 35.0]`);
    }
  });

  // ==========================================
  // NHOM 6: DRIVER SCRIPT RUN.SH & PARSER
  // ==========================================
  console.log('\nNhom 6: Sinh kịch bản run.sh va parse output chuẩn Themis');

  await runTest('generateThemisRunScript tao dung kich ban bash voi timeout, START/END date', () => {
    const script = generateThemisRunScript(20, 1.0, 'cpp');
    assert.ok(script.includes('#!/bin/bash'));
    assert.ok(script.includes('g++ -O2 -w solution.cpp -o solution'));
    assert.ok(script.includes('TOTAL_TESTS=20'));
    assert.ok(script.includes('TIME_LIMIT=1.0'));
    assert.ok(script.includes('START=$(date +%s%3N)'));
    assert.ok(script.includes('timeout $TIME_LIMIT ./solution < "test$i.in" > "out$i.txt"'));
    assert.ok(script.includes('END=$(date +%s%3N)'));
    assert.ok(script.includes('EXEC_TIME=$((END - START))'));
    assert.ok(script.includes('VERDICT: TLE'));
    assert.ok(script.includes('VERDICT: RTE'));
    assert.ok(script.includes('VERDICT: OK'));
  });

  await runTest('generateThemisRunScript ho tro Python voi syntax check py_compile', () => {
    const script = generateThemisRunScript(10, 2.0, 'python');
    assert.ok(script.includes('python3 -m py_compile solution.py'));
    assert.ok(script.includes('TOTAL_TESTS=10'));
    assert.ok(script.includes('TIME_LIMIT=2.0'));
  });

  await runTest('parseThemisBashOutput trich xuat chinh xac loi bien dich (CE)', () => {
    const mockOutput = `COMPILATION_ERROR
solution.cpp: In function 'int main()':
solution.cpp:6:5: error: 'ans' was not declared in this scope`;

    const parsed = parseThemisBashOutput(mockOutput);
    assert.equal(parsed.isCompilationError, true);
    assert.ok(parsed.compilationMessage?.includes("'ans' was not declared in this scope"));
    assert.equal(parsed.tests.size, 0);
  });

  await runTest('parseThemisBashOutput boc tach dung thoi gian mili-giay, TLE, RTE va output', () => {
    const mockOutput = `COMPILATION_SUCCESS
---TEST 1---
VERDICT: OK
TIME: 45
OUTPUT:
100
---END TEST 1---
---TEST 2---
VERDICT: TLE
TIME: 1050
---END TEST 2---
---TEST 3---
VERDICT: RTE
TIME: 8
---END TEST 3---
---TEST 4---
VERDICT: OK
TIME: 0
OUTPUT:
200
---END TEST 4---`;

    const parsed = parseThemisBashOutput(mockOutput);
    assert.equal(parsed.isCompilationError, false);
    assert.equal(parsed.tests.size, 4);

    const t1 = parsed.tests.get(1)!;
    assert.equal(t1.verdict, 'OK');
    assert.equal(t1.timeMs, 45);
    assert.equal(t1.output.trim(), '100');

    const t2 = parsed.tests.get(2)!;
    assert.equal(t2.verdict, 'TLE');
    assert.equal(t2.timeMs, 1050);

    const t3 = parsed.tests.get(3)!;
    assert.equal(t3.verdict, 'RTE');
    assert.equal(t3.timeMs, 8);

    const t4 = parsed.tests.get(4)!;
    assert.equal(t4.verdict, 'OK');
    assert.equal(t4.timeMs, 0);
    assert.equal(t4.output.trim(), '200');

    // Kiem tra cong thuc chuyen doi sang thoi gian giay:
    // Neu timeMs = 45 -> 0.045s
    const sec1 = Math.max(0.001, +(t1.timeMs / 1000).toFixed(3));
    assert.equal(sec1, 0.045);

    // Neu timeMs = 0 -> 0.001s (tuyet doi khong bi 1.000s mac dinh)
    const sec4 = Math.max(0.001, +(t4.timeMs / 1000).toFixed(3));
    assert.equal(sec4, 0.001);
  });

  // ==========================================
  // NHOM 7: GRADE SUBMISSION AN TOAN VOI DE KHONG TEST
  // ==========================================
  console.log('\nNhom 7: Cham diem an toan khi bai tap chua co test case');

  await runTest('gradeSubmission tra ve ket qua em dep va thong bao ro rang khi de 0 test', async () => {
    const emptyProblem: Problem = createMockProblem({
      id: 'prob_empty',
      code: 'EMPTY',
      title: 'Bai Chua Co Test',
      topicId: 't1',
      description: 'Chua co test',
    });

    const res = await gradeSubmission(emptyProblem, 'int main(){return 0;}', 'cpp');
    assert.equal(res.totalTests, 0);
    assert.equal(res.passedCount, 0);
    assert.equal(res.totalPointsEarned, 0);
    assert.ok(res.compilationMessage?.includes('chưa có bộ test case'));
  });

  // ==========================================
  console.log('\nNhom 8: Luu tru va phuc hoi dieu huong (Reload Persistence)');

  await runTest('storageService luu va khoi phuc activeClassId, currentTab, selectedProblemId', async () => {
    storageService.setActiveClassId('cls_123');
    assert.equal(storageService.getActiveClassId(), 'cls_123');
    storageService.setActiveClassId(null);
    assert.equal(storageService.getActiveClassId(), null);

    storageService.setCurrentTab('submissions');
    assert.equal(storageService.getCurrentTab(), 'submissions');

    storageService.setSelectedProblemId('prob_456');
    assert.equal(storageService.getSelectedProblemId(), 'prob_456');
    storageService.setSelectedProblemId(null);
    assert.equal(storageService.getSelectedProblemId(), null);
  });

  // ==========================================
  console.log('\nNhom 9: Quy trinh phe duyet hoc sinh vao lop (Student Join Approval)');

  await runTest('Hoc sinh nhap ma vao lop phai cho giao vien duyet truoc khi duoc vao lop chinh thuc', async () => {
    const testClass = storageService.addClass({ className: 'Lop Chuyen Tin', description: 'Mo ta' });
    const studentId = 'test_stu_approval';
    storageService.addStudent({
      id: studentId,
      fullName: 'Học sinh Test Duyệt',
      username: 'test_stu_approval',
      password: '123',
      createdAt: new Date().toISOString(),
    });

    // 1. Hoc sinh nhap ma vao lop -> Bat buoc o trang thai Cho Duyet (pending = true)
    const res = storageService.joinClassByCode(studentId, testClass.joinCode);
    assert.equal(res.success, true);
    assert.equal(res.pending, true);

    // 2. Kiem tra hoc sinh co ten trong danh sach Cho Duyet cua giao vien
    const pendingStudents = storageService.getPendingStudentsInClass(testClass.id);
    assert.ok(pendingStudents.some((p) => p.student.id === studentId));

    // 3. Hoc sinh CHUA duoc phep co mat trong lop chinh thuc
    const activeBeforeApproval = storageService.getStudentsInClass(testClass.id);
    assert.equal(activeBeforeApproval.some((s) => s.id === studentId), false);

    // 4. Giao vien bam phe duyet (approve)
    storageService.approveStudentJoin(testClass.id, studentId);

    // 5. Sau khi giao vien duyet -> Hoc sinh chinh thuc co mat trong lop
    const activeAfterApproval = storageService.getStudentsInClass(testClass.id);
    assert.ok(activeAfterApproval.some((s) => s.id === studentId));
  });

  // ==========================================
  console.log('\nNhom 10: Quan ly tai khoan hoc sinh (Doi mat khau, Xoa acc va Don dep sach lich su)');

  await runTest('storageService.updateStudentPassword cap nhat dung mat khau hoc sinh', async () => {
    const studentId = 'test_stu_pwd';
    storageService.addStudent({
      id: studentId,
      fullName: 'Học sinh Đổi Pass',
      username: 'stu_pass',
      password: '123',
      createdAt: new Date().toISOString(),
    });

    storageService.updateStudentPassword(studentId, 'new_secret_999');
    const updated = storageService.getStudents().find((s) => s.id === studentId);
    assert.equal(updated?.password, 'new_secret_999');
  });

  await runTest('Xoa hoc sinh se xoa sach lich su nop bai va lop hoc, tao lai la acc hoan toan moi', async () => {
    const studentId = 'test_stu_purge';
    const username = 'test_purge_user';
    const fullName = 'Nguyễn Văn Test';

    storageService.addStudent({
      id: studentId,
      fullName,
      username,
      password: '123',
      createdAt: new Date().toISOString(),
    });

    // Gia lap hoc sinh co submission trong he thong
    const dummySub = {
      id: 'sub_dummy_1',
      problemId: 'prob_test_1',
      problemCode: 'TEST',
      problemTitle: 'Bai Test',
      userId: studentId,
      userName: fullName,
      language: 'cpp' as const,
      sourceCode: 'int main(){}',
      submittedAt: new Date().toISOString(),
      status: 'COMPLETED' as const,
      totalPointsEarned: 10,
      maxTotalPoints: 10,
      passedCount: 1,
      totalTests: 1,
      overallVerdict: 'AC' as const,
      executionTime: 0.01,
      memory: 2.1,
      testResults: [],
    };
    storageService.saveSubmission(dummySub);

    // Kiem tra truoc khi xoa: co 1 submission va stats > 0
    const statsBefore = storageService.getUserStats({
      id: studentId,
      fullName,
      username,
      password: '123',
      createdAt: '',
    });
    assert.equal(statsBefore.totalSubmissions, 1);
    assert.equal(statsBefore.solvedCount, 1);

    // Giao vien xoa tai khoan
    storageService.deleteStudent(studentId);
    storageService.deleteSubmissionsForStudent(studentId, username, fullName);
    storageService.removeStudentFromAllClasses(studentId, username);

    // Kiem tra danh sach submissions: bai lam da bi xoa sach khoi man giao vien
    const subsRemaining = storageService.getSubmissions().filter((s) => s.userId === studentId || s.userName === fullName);
    assert.equal(subsRemaining.length, 0, 'Submissions cua hoc sinh bi xoa phai ve 0');

    // Tao lai 1 acc y het username va fullName
    const newStudentId = 'test_stu_purge_new_v2';
    storageService.addStudent({
      id: newStudentId,
      fullName,
      username,
      password: '123',
      createdAt: new Date().toISOString(),
    });

    // Acc moi kiem tra stats phai la 0, khong duoc thay lich su cu
    const statsAfterRecreate = storageService.getUserStats({
      id: newStudentId,
      fullName,
      username,
      password: '123',
      createdAt: '',
    });
    assert.equal(statsAfterRecreate.totalSubmissions, 0, 'Tai khoan moi phai co 0 submissions');
    assert.equal(statsAfterRecreate.solvedCount, 0, 'Tai khoan moi phai co 0 bai AC');
  });

  // ==========================================
  // NHOM 11: XAC THUC TOKEN & COOKIES SESSION BEN VUNG
  // ==========================================
  console.log('\nNhom 11: Xac thuc Token & Cookies Session ben vung');

  await runTest('storageService luu, khoi phuc va gia han session hoc sinh ben vung', async () => {
    const studentData = {
      id: 'stu_cookie_test',
      fullName: 'Học Sinh Cookie',
      username: 'student_cookie',
      password: '123',
      createdAt: new Date().toISOString(),
    };

    // Luu session
    storageService.setStudentSession(studentData);
    const retrieved = storageService.getStudentSession();
    assert.ok(retrieved);
    assert.equal(retrieved.username, 'student_cookie');

    // Gia han sliding session
    storageService.refreshSessionExpiry();
    const refreshed = storageService.getStudentSession();
    assert.equal(refreshed?.username, 'student_cookie');

    // Admin session
    storageService.setAdminSessionActive(true);
    assert.equal(storageService.isAdminSessionActive(), true);
    storageService.setAdminSessionActive(false);
    assert.equal(storageService.isAdminSessionActive(), false);

    // Xoa session
    storageService.setStudentSession(null);
    assert.equal(storageService.getStudentSession(), null);
  });

  // ==========================================
  console.log('\nNhom 12: Tien do Full AC va bao toan ket qua toi da (Full AC Persistence)');

  await runTest('Chi tinh SOLVED khi dat full test va bao toan Full AC khi nop lai bi loi', async () => {
    const studentUser: StudentUser = {
      id: 'stu_progress_test',
      fullName: 'Hoc Sinh Test Tien Do',
      username: 'stu_progress_test',
      createdAt: new Date().toISOString(),
    };

    // 1. Bai 1 chi dung 1/20 test (0.5/10) -> Trang thai phai la PARTIAL, khong phai SOLVED
    const partialSub: Submission = {
      id: 'sub_partial_1',
      problemId: 'prob_bai1',
      problemCode: 'BAI1',
      problemTitle: 'Bai 1',
      userId: studentUser.id,
      userName: studentUser.fullName,
      language: 'cpp',
      sourceCode: 'code',
      submittedAt: new Date(Date.now() - 5000).toISOString(),
      status: 'COMPLETED',
      totalPointsEarned: 0.5,
      maxTotalPoints: 10,
      passedCount: 1,
      totalTests: 20,
      overallVerdict: 'WA',
      executionTime: 10,
      memory: 1.5,
      testResults: [],
      freopenHandled: false,
    };
    storageService.saveSubmissions([partialSub]);
    assert.equal(storageService.getProblemStatus('prob_bai1', 10, studentUser), 'PARTIAL');

    // 2. Bai 2 dung 20/20 test (10/10) -> Trang thai la SOLVED
    const fullSub: Submission = {
      id: 'sub_full_1',
      problemId: 'prob_bai2',
      problemCode: 'BAI2',
      problemTitle: 'Bai 2',
      userId: studentUser.id,
      userName: studentUser.fullName,
      language: 'cpp',
      sourceCode: 'code',
      submittedAt: new Date(Date.now() - 3000).toISOString(),
      status: 'COMPLETED',
      totalPointsEarned: 10,
      maxTotalPoints: 10,
      passedCount: 20,
      totalTests: 20,
      overallVerdict: 'AC',
      executionTime: 10,
      memory: 1.5,
      testResults: [],
      freopenHandled: false,
    };
    storageService.saveSubmissions([partialSub, fullSub]);
    assert.equal(storageService.getProblemStatus('prob_bai2', 10, studentUser), 'SOLVED');

    // 3. Hoc sinh nop lai Bai 2 nhung bi loi/khong full (0.5/10) -> Bai 2 van phai la SOLVED vi tung Full AC
    const subsequentFailSub: Submission = {
      id: 'sub_fail_after_full',
      problemId: 'prob_bai2',
      problemCode: 'BAI2',
      problemTitle: 'Bai 2',
      userId: studentUser.id,
      userName: studentUser.fullName,
      language: 'cpp',
      sourceCode: 'code thử cách khác',
      submittedAt: new Date().toISOString(),
      status: 'COMPLETED',
      totalPointsEarned: 0.5,
      maxTotalPoints: 10,
      passedCount: 1,
      totalTests: 20,
      overallVerdict: 'WA',
      executionTime: 10,
      memory: 1.5,
      testResults: [],
      freopenHandled: false,
    };
    storageService.saveSubmissions([partialSub, fullSub, subsequentFailSub]);
    assert.equal(storageService.getProblemStatus('prob_bai2', 10, studentUser), 'SOLVED');
  });

  console.log('\nNhom 13: Bao ve va duy tri ho ten tuy chinh cua hoc sinh (Custom Name Persistence)');

  await runTest('Hoc sinh doi ten tu "Minh Đức" sang "Lê Duy Đức Minh", khi logout va login lai khong bi reset ve "Minh Đức"', async () => {
    const studentId = 'student_test_minh';
    const email = 'minh.ldd@sis.hust.edu.vn';
    const originalOauthName = 'Minh Đức';
    const newCustomName = 'Lê Duy Đức Minh';

    // 1. Truoc khi doi ten, lay fallback tu Google OAuth tra ve Minh Duc
    const initialName = resolveStudentFullName(studentId, email, originalOauthName);
    assert.equal(initialName, 'Minh Đức');

    // 2. Hoc sinh thao tac doi ten thanh "Lê Duy Đức Minh"
    storageService.setStudentCustomName(studentId, email, newCustomName);
    storageService.setStudentSession({
      id: studentId,
      fullName: newCustomName,
      username: email,
      email: email,
      password: '',
      createdAt: new Date().toISOString(),
    });

    // 3. Hoc sinh dang xuat (logoutStudent) -> session bi xoa
    storageService.setStudentSession(null);
    assert.equal(storageService.getStudentSession(), null);

    // 4. Hoc sinh dang nhap lai bang Google (Google OAuth lai gui ve user_metadata voi full_name = "Minh Đức")
    const resolvedOnLogin = resolveStudentFullName(studentId, email, originalOauthName);

    // KET QUA: Ten phai la "Lê Duy Đức Minh", tuyet doi khong bi reset ve "Minh Đức"!
    assert.equal(resolvedOnLogin, 'Lê Duy Đức Minh');
  });

  console.log('\nNhom 14: Bao toan lich su nop bai cua hoc sinh sau khi doi ten (Submission History Persistence After Name Change)');

  await runTest('Hoc sinh nop bai roi doi ten tu "Minh Đức" sang "Đức Minh", lich su nop bai va trang thai khong bao gio bi mat', async () => {
    const studentId = '2bd92891-785d-4c67-801b-92148026a5eb';
    const email = 'minh.ldd@sis.hust.edu.vn';
    const oldName = 'Minh Đức';
    const newName = 'Đức Minh';

    let student: StudentUser = {
      id: studentId,
      fullName: oldName,
      username: email,
      email: email,
      password: '',
      createdAt: new Date().toISOString(),
    };

    // Gia lap hoc sinh nop bai khi con mang ten cu "Minh Đức"
    const subId = 'sub_history_rename_test';
    const problemId = 'prob_math_01';
    const testSub: Submission = {
      id: subId,
      problemId: problemId,
      problemCode: 'MATH01',
      problemTitle: 'Tính tổng',
      userId: studentId, // UUID luu trong submission
      userName: oldName, // Ten cu
      language: 'cpp',
      sourceCode: '#include <iostream>',
      status: 'COMPLETED',
      overallVerdict: 'AC',
      totalPointsEarned: 10,
      maxTotalPoints: 10,
      passedCount: 5,
      totalTests: 5,
      executionTime: 0.05,
      memory: 2.1,
      submittedAt: new Date().toISOString(),
    };

    storageService.saveSubmission(testSub);

    // 1. Kiem tra truoc khi doi ten: hoc sinh tim thay bai nop cua minh
    const statsBefore = storageService.getUserStats(student);
    assert.equal(statsBefore.totalSubmissions, 1, 'Truoc khi doi ten phai co 1 bai nop');
    assert.equal(storageService.getProblemStatus(problemId, 10, student), 'SOLVED');

    // 2. Hoc sinh thao tac doi ten sang "Đức Minh"
    storageService.setStudentCustomName(studentId, email, newName);
    student = {
      ...student,
      fullName: newName,
    };
    storageService.setStudentSession(student);

    // 3. Sau khi doi ten, du bai nop luu ten cu tren Cloud hay Database, stats va problem status van bao toan 100%
    const statsAfter = storageService.getUserStats(student);
    assert.equal(statsAfter.totalSubmissions, 1, 'Sau khi doi ten lich su nop bai KHONG DUOC BI MAT');
    assert.equal(statsAfter.solvedCount, 1, 'Sau khi doi ten so bai solved van phai la 1');
    assert.equal(storageService.getProblemStatus(problemId, 10, student), 'SOLVED', 'Trang thai bai van la SOLVED');

    // 4. Kiem tra bo loc hien thi trong SubmissionHistory:
    // Kiem tra matcher phai tra ve true vi sub.userId === currentStudent.id
    const sId = student.id.toLowerCase();
    const sUser = (student.username || '').toLowerCase();
    const sEmail = (student.email || '').toLowerCase();
    const sName = student.fullName.toLowerCase();
    const customName = storageService.getStudentCustomName(student.id, student.email)?.toLowerCase();

    const subUser = (testSub.userId || '').toLowerCase();
    const subName = (testSub.userName || '').toLowerCase();

    const matchId = Boolean(sId && subUser && subUser === sId);
    const matchUser = Boolean(sUser && subUser && subUser === sUser);
    const matchEmail = Boolean(sEmail && subUser && subUser === sEmail);
    const matchName = Boolean(sName && subName && subName === sName);
    const matchCustom = Boolean(customName && subName && subName === customName);

    const isVisibleToStudent = matchId || matchUser || matchEmail || matchName || matchCustom;
    assert.equal(isVisibleToStudent, true, 'Bai nop phai luon hien thi trong man lich su nop bai cua hoc sinh sau khi doi ten');
  });

  console.log('\n[NHOM 6] CO LAP LOP HOC GIUA CAC GIAO VIEN & KHO BAI CHUNG');

  await runTest('isTopicAssignedToClass: ALL chi ap dung cho lop cua cung giao vien, gan dich danh hoat dong xuyen giao vien', () => {
    const clsA: Classroom = {
      id: 'cls_a1',
      className: 'Lop A1',
      description: '',
      teacherId: 'teacher.a@gmail.com',
      joinCode: 'AAAA11',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const clsB: Classroom = {
      id: 'cls_b1',
      className: 'Lop B1',
      description: '',
      teacherId: 'teacher.b@gmail.com',
      joinCode: 'BBBB11',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const topicAllOfA: Topic = {
      id: 't_1',
      name: 'Mang 1 chieu',
      order: 1,
      classId: 'ALL',
      classIds: ['ALL'],
      teacherId: 'teacher.a@gmail.com',
    };
    assert.equal(isTopicAssignedToClass(topicAllOfA, clsA.id, clsA), true, 'ALL phai hien thi o lop cung giao vien A');
    assert.equal(isTopicAssignedToClass(topicAllOfA, clsB.id, clsB), false, 'ALL cua giao vien A khong duoc tu dong gan vao lop giao vien B');

    const sharedTopicWithB: Topic = {
      ...topicAllOfA,
      classIds: ['ALL', clsB.id],
    };
    assert.equal(isTopicAssignedToClass(sharedTopicWithB, clsB.id, clsB), true, 'Gan dich danh cls_b1 phai hien thi o lop giao vien B');
  });

  await runTest('mergeTeacherTopicClassIds: Bao toan lop va ALL cua giao vien khac khi sua chu de dung chung', () => {
    const mergedWhenBAdds = mergeTeacherTopicClassIds(
      ['ALL', 'cls_a1'],
      ['cls_b1', 'cls_b2'],
      ['cls_b1'],
      false
    );
    assert.equal(mergedWhenBAdds.includes('ALL'), true, 'Phai giu ALL cua chu so huu goc');
    assert.equal(mergedWhenBAdds.includes('cls_a1'), true, 'Phai giu lop cua giao vien khac');
    assert.equal(mergedWhenBAdds.includes('cls_b1'), true, 'Phai them lop cua giao vien B');
    assert.equal(mergedWhenBAdds.includes('cls_b2'), false, 'Khong them lop B chua chon');

    const mergedWhenBRemoves = mergeTeacherTopicClassIds(
      ['ALL', 'cls_a1', 'cls_b1'],
      ['cls_b1', 'cls_b2'],
      [],
      false
    );
    assert.deepEqual(mergedWhenBRemoves, ['ALL', 'cls_a1'], 'Bo chon lop B khong duoc xoa lop A hay ALL');
  });

  await runTest('Co-teachers: normalizeCoTeacherIds, isClassOwner va isTeacherAssignedToClass', () => {
    const normalized = normalizeCoTeacherIds(
      ['  Co1@Gmail.com ', 'owner@gmail.com', 'co1@gmail.com', 'admin', '', 'CO2@gmail.com'],
      'Owner@gmail.com'
    );
    assert.deepEqual(
      normalized,
      ['co1@gmail.com', 'co2@gmail.com'],
      'Phai chuan hoa lowercase, loai trung lap, loai owner va loai system admin'
    );

    const sharedClass: Classroom = {
      id: 'cls_shared',
      className: 'Lop Nhieu GV',
      description: '',
      teacherId: 'owner@gmail.com',
      coTeacherIds: ['co1@gmail.com', 'co2@gmail.com'],
      joinCode: 'SHARE1',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    assert.equal(isClassOwner(sharedClass, 'OWNER@gmail.com'), true, 'GV chinh phai la owner');
    assert.equal(isClassOwner(sharedClass, 'co1@gmail.com'), false, 'GV dong giang day KHONG phai owner (khong duoc xoa lop)');
    assert.equal(isTeacherAssignedToClass(sharedClass, 'owner@gmail.com'), true, 'GV chinh phai xem/quan ly duoc lop');
    assert.equal(isTeacherAssignedToClass(sharedClass, 'CO1@gmail.com'), true, 'GV dong giang day phai xem/quan ly duoc lop');
    assert.equal(isTeacherAssignedToClass(sharedClass, 'co2@gmail.com'), true, 'GV dong giang day thu 2 phai xem/quan ly duoc lop');
    assert.equal(isTeacherAssignedToClass(sharedClass, 'stranger@gmail.com'), false, 'GV khac khong duoc gán khong duoc thay lop');
  });

  // ==========================================
  // NHOM 8: CHE DO THI THU (MOCK EXAM)
  // ==========================================
  console.log('\nNhom 8: Che do Thi thu (Roster, Folder SBD0x, Dong ho, Xep hang)');

  await runTest('Mock Exam: parseRosterText ho tro nhieu dinh dang, bo header va loai trung SBD', () => {
    const raw = [
      'SBD\tHọ và Tên',
      'sbd01\tNguyễn Văn An',
      'SBD02, Trần Thị Bình',
      'SBD03 - Lê Hoàng Cường',
      'sbd01 | Tên Bị Trùng',
      'SBD04;Phạm Minh Dũng',
    ].join('\n');

    const parsed = parseRosterText(raw);
    assert.deepEqual(parsed, [
      { sbd: 'SBD01', fullName: 'Nguyễn Văn An' },
      { sbd: 'SBD02', fullName: 'Trần Thị Bình' },
      { sbd: 'SBD03', fullName: 'Lê Hoàng Cường' },
      { sbd: 'SBD04', fullName: 'Phạm Minh Dũng' },
    ]);
  });

  await runTest('Mock Exam: matchSubmissionFolderFiles khop thu muc SBD0x va file BAI1.cpp, bai2.CPP, bo file rac', () => {
    const roster: MockExamRosterEntry[] = [
      { sbd: 'SBD01', fullName: 'Nguyễn Văn An' },
      { sbd: 'SBD02', fullName: 'Trần Thị Bình' },
    ];
    const problemsCfg: MockExamProblemConfig[] = [
      { problemId: '__mockprob_e1_1', code: 'BAI1', maxPoints: 10, timeLimit: 1, memoryLimit: 1024, testCount: 10, order: 1 },
      { problemId: '__mockprob_e1_2', code: 'BAI2', maxPoints: 10, timeLimit: 1, memoryLimit: 1024, testCount: 10, order: 2 },
      { problemId: '__mockprob_e1_3', code: 'BAI3', maxPoints: 10, timeLimit: 1, memoryLimit: 1024, testCount: 10, order: 3 },
    ];

    const okFolder = matchSubmissionFolderFiles(
      'sbd01',
      [
        { relativePath: 'sbd01/BAI1.cpp', name: 'BAI1.cpp', size: 120, content: 'int main(){return 0;}' },
        { relativePath: 'sbd01/bai2.CPP', name: 'bai2.CPP', size: 150, content: 'int main(){return 0;}' },
        { relativePath: 'sbd01/BAI3/BAI3.py', name: 'BAI3.py', size: 80, content: 'print(1)' },
        { relativePath: 'sbd01/BAI1.exe', name: 'BAI1.exe', size: 50000, content: 'binary' },
        { relativePath: 'sbd01/.DS_Store', name: '.DS_Store', size: 100, content: 'junk' },
      ],
      problemsCfg,
      roster
    );

    assert.equal(okFolder.matchedStudent?.sbd, 'SBD01');
    assert.equal(okFolder.matchedStudent?.fullName, 'Nguyễn Văn An');
    assert.equal(okFolder.matchedFiles.length, 3);
    assert.deepEqual(okFolder.matchedFiles.map((f) => `${f.problemCode}:${f.language}`), [
      'BAI1:cpp',
      'BAI2:cpp',
      'BAI3:python',
    ]);
    assert.equal(okFolder.missingProblemCodes.length, 0);
    assert.equal(okFolder.errorMessage, undefined);

    const badFolder = matchSubmissionFolderFiles(
      'SBD99',
      [{ relativePath: 'SBD99/BAI1.cpp', name: 'BAI1.cpp', size: 100, content: 'int main(){}' }],
      problemsCfg,
      roster
    );
    assert.equal(badFolder.matchedStudent, null);
    assert.ok(badFolder.errorMessage);
  });

  await runTest('Mock Exam: getMockExamWindowState cho che do sync va individual', () => {
    const openIso = '2026-12-20T01:00:00.000Z'; // 08:00 VN
    const openMs = Date.parse(openIso);

    const upcoming = getMockExamWindowState(
      { openAt: openIso, durationMinutes: 120, timingMode: 'sync' },
      null,
      openMs - 5 * 60 * 1000
    );
    assert.equal(upcoming.phase, 'UPCOMING');
    assert.equal(upcoming.untilOpenMs, 5 * 60 * 1000);

    const openSync = getMockExamWindowState(
      { openAt: openIso, durationMinutes: 120, timingMode: 'sync' },
      null,
      openMs + 10 * 60 * 1000
    );
    assert.equal(openSync.phase, 'OPEN');
    assert.equal(openSync.remainingMs, 110 * 60 * 1000);

    const endedSync = getMockExamWindowState(
      { openAt: openIso, durationMinutes: 120, timingMode: 'sync' },
      null,
      openMs + 125 * 60 * 1000
    );
    assert.equal(endedSync.phase, 'ENDED');

    const inProgressInd = getMockExamWindowState(
      { openAt: openIso, durationMinutes: 60, timingMode: 'individual' },
      {
        startedAt: new Date(openMs + 30 * 60 * 1000).toISOString(),
        deadlineAt: new Date(openMs + 90 * 60 * 1000).toISOString(),
        status: 'IN_PROGRESS',
      },
      openMs + 50 * 60 * 1000
    );
    assert.equal(inProgressInd.phase, 'IN_PROGRESS');
    assert.equal(inProgressInd.remainingMs, 40 * 60 * 1000);

    const submitted = getMockExamWindowState(
      { openAt: openIso, durationMinutes: 120, timingMode: 'sync' },
      {
        startedAt: openIso,
        deadlineAt: new Date(openMs + 120 * 60 * 1000).toISOString(),
        status: 'SUBMITTED',
      },
      openMs + 15 * 60 * 1000
    );
    assert.equal(submitted.phase, 'SUBMITTED');
  });

  await runTest('Mock Exam: computeMockExamRankings tinh diem tung bai, tong diem va dong hang 1, 2, 2, 4', () => {
    const roster: MockExamRosterEntry[] = [
      { sbd: 'SBD01', fullName: 'Nguyễn Văn A' },
      { sbd: 'SBD02', fullName: 'Trần Thị B' },
      { sbd: 'SBD03', fullName: 'Lê Văn C' },
      { sbd: 'SBD04', fullName: 'Phạm Thị D' },
      { sbd: 'SBD05', fullName: 'Hoàng Văn E' },
    ];
    const problemsCfg: MockExamProblemConfig[] = [
      { problemId: '__mockprob_e1_1', code: 'BAI1', maxPoints: 10, timeLimit: 1, memoryLimit: 1024, testCount: 10, order: 1 },
      { problemId: '__mockprob_e1_2', code: 'BAI2', maxPoints: 10, timeLimit: 1, memoryLimit: 1024, testCount: 10, order: 2 },
    ];
    const attempts: MockExamAttempt[] = [
      {
        id: 'att1',
        examId: 'e1',
        userId: 'u1',
        sbd: 'SBD01',
        studentName: 'Nguyễn Văn A',
        startedAt: '2026-12-20T01:00:00Z',
        deadlineAt: '2026-12-20T03:00:00Z',
        submittedAt: '2026-12-20T02:10:00Z',
        autoSubmitted: false,
        status: 'SUBMITTED',
        filesMeta: [
          { problemCode: 'BAI1', fileName: 'BAI1.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD01_BAI1' },
          { problemCode: 'BAI2', fileName: 'BAI2.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD01_BAI2' },
        ],
      },
      {
        id: 'att2',
        examId: 'e1',
        userId: 'u2',
        sbd: 'SBD02',
        studentName: 'Trần Thị B',
        startedAt: '2026-12-20T01:00:00Z',
        deadlineAt: '2026-12-20T03:00:00Z',
        submittedAt: '2026-12-20T02:20:00Z',
        autoSubmitted: false,
        status: 'SUBMITTED',
        filesMeta: [
          { problemCode: 'BAI1', fileName: 'BAI1.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD02_BAI1' },
          { problemCode: 'BAI2', fileName: 'BAI2.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD02_BAI2' },
        ],
      },
      {
        id: 'att3',
        examId: 'e1',
        userId: 'u3',
        sbd: 'SBD03',
        studentName: 'Lê Văn C',
        startedAt: '2026-12-20T01:00:00Z',
        deadlineAt: '2026-12-20T03:00:00Z',
        submittedAt: '2026-12-20T02:05:00Z',
        autoSubmitted: false,
        status: 'SUBMITTED',
        filesMeta: [
          { problemCode: 'BAI1', fileName: 'BAI1.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD03_BAI1' },
          { problemCode: 'BAI2', fileName: 'BAI2.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD03_BAI2' },
        ],
      },
      {
        id: 'att4',
        examId: 'e1',
        userId: 'u4',
        sbd: 'SBD04',
        studentName: 'Phạm Thị D',
        startedAt: '2026-12-20T01:00:00Z',
        deadlineAt: '2026-12-20T03:00:00Z',
        submittedAt: '2026-12-20T02:30:00Z',
        autoSubmitted: true,
        status: 'SUBMITTED',
        filesMeta: [
          { problemCode: 'BAI1', fileName: 'BAI1.cpp', language: 'cpp', submissionId: 'mocksub_e1_SBD04_BAI1' },
        ],
      },
    ];

    const makeSub = (id: string, pid: string, code: string, uid: string, pts: number): Submission => ({
      id,
      problemId: pid,
      problemCode: code,
      problemTitle: code,
      userId: uid,
      userName: uid,
      language: 'cpp',
      sourceCode: '',
      submittedAt: '2026-12-20T02:00:00Z',
      status: 'COMPLETED',
      totalPointsEarned: pts,
      maxTotalPoints: 10,
      passedCount: pts,
      totalTests: 10,
      overallVerdict: pts === 10 ? 'AC' : 'WA',
      executionTime: 0.05,
      memory: 2,
      testResults: [],
    });

    const subs: Submission[] = [
      makeSub('mocksub_e1_SBD01_BAI1', '__mockprob_e1_1', 'BAI1', 'u1', 10),
      makeSub('mocksub_e1_SBD01_BAI2', '__mockprob_e1_2', 'BAI2', 'u1', 10), // 20đ -> #1
      makeSub('mocksub_e1_SBD02_BAI1', '__mockprob_e1_1', 'BAI1', 'u2', 8),
      makeSub('mocksub_e1_SBD02_BAI2', '__mockprob_e1_2', 'BAI2', 'u2', 7),  // 15đ -> #2
      makeSub('mocksub_e1_SBD03_BAI1', '__mockprob_e1_1', 'BAI1', 'u3', 10),
      makeSub('mocksub_e1_SBD03_BAI2', '__mockprob_e1_2', 'BAI2', 'u3', 5),  // 15đ -> #2
      makeSub('mocksub_e1_SBD04_BAI1', '__mockprob_e1_1', 'BAI1', 'u4', 6),  // 6đ  -> #4
    ];

    const ranked = computeMockExamRankings(roster, attempts, subs, problemsCfg);
    assert.equal(ranked.length, 5);
    assert.deepEqual(
      ranked.map((r) => ({ sbd: r.sbd, total: r.totalPoints, rank: r.rank })),
      [
        { sbd: 'SBD01', total: 20, rank: 1 },
        { sbd: 'SBD03', total: 15, rank: 2 },
        { sbd: 'SBD02', total: 15, rank: 2 },
        { sbd: 'SBD04', total: 6, rank: 4 },
        { sbd: 'SBD05', total: 0, rank: null },
      ]
    );
  });

  await runTest('Retention 15 ngay: isSubmissionOlderThanDays phan biet dung moc 15 ngay', () => {
    const baseMs = Date.parse('2026-12-20T00:00:00.000Z');
    const dayMs = 24 * 60 * 60 * 1000;
    const withinLimit = new Date(baseMs - (14 * dayMs + 23 * 60 * 60 * 1000)).toISOString();
    const exactLimit = new Date(baseMs - 15 * dayMs).toISOString();
    const expired = new Date(baseMs - (15 * dayMs + 1000)).toISOString();

    assert.equal(SUBMISSION_RETENTION_DAYS, 15);
    assert.equal(isSubmissionOlderThanDays(withinLimit, 15, baseMs), false);
    assert.equal(isSubmissionOlderThanDays(exactLimit, 15, baseMs), false);
    assert.equal(isSubmissionOlderThanDays(expired, 15, baseMs), true);
    assert.equal(isSubmissionOlderThanDays('', 15, baseMs), false);
    assert.equal(isSubmissionOlderThanDays('invalid-date', 15, baseMs), false);
  });

  // ==========================================
  // NHOM 9: KHOA HOC TU HOC C++ (VIDEO AN NGUON, GOI Y 3 BAC, LIVE, ZALO)
  // ==========================================
  console.log('\nNhom 9: Khoa hoc tu hoc C++');

  await runTest('Khoa hoc: parseCleanVideoSource chuyen dung YouTube, Drive va chan javascript:', () => {
    const yt = parseCleanVideoSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(yt?.provider, 'youtube');
    assert.ok(yt?.embedUrl.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'));

    const ytShort = parseCleanVideoSource('https://youtu.be/abcDEF_123');
    assert.equal(ytShort?.provider, 'youtube');
    assert.ok(ytShort?.embedUrl.includes('abcDEF_123'));

    const drv = parseCleanVideoSource('https://drive.google.com/file/d/1XyZ_abC12345/view?usp=sharing');
    assert.equal(drv?.provider, 'drive');
    assert.equal(drv?.embedUrl, 'https://drive.google.com/file/d/1XyZ_abC12345/preview');

    const drvOpen = parseCleanVideoSource('https://drive.google.com/open?id=998877_AA');
    assert.equal(drvOpen?.provider, 'drive');
    assert.equal(drvOpen?.embedUrl, 'https://drive.google.com/file/d/998877_AA/preview');

    assert.equal(parseCleanVideoSource('javascript:alert(1)'), null);
    assert.equal(parseCleanVideoSource(''), null);
  });

  await runTest('Khoa hoc: computeHintUnlockState mo goi y theo moc 3 / 6 / 10 lan sai, 24h va chi mo loi giai sau AC', () => {
    const baseMs = Date.parse('2026-12-20T10:00:00.000Z');
    const twoHoursAgo = new Date(baseMs - 2 * 60 * 60 * 1000).toISOString();
    const twentyFiveHoursAgo = new Date(baseMs - 25 * 60 * 60 * 1000).toISOString();

    const s0 = computeHintUnlockState({ wrongAttempts: 2, firstAttemptAt: twoHoursAgo, solvedAt: null }, baseMs);
    assert.equal(s0.hint1Unlocked, false);
    assert.equal(s0.solutionUnlocked, false);

    const s3 = computeHintUnlockState({ wrongAttempts: 3, firstAttemptAt: twoHoursAgo, solvedAt: null }, baseMs);
    assert.equal(s3.hint1Unlocked, true);
    assert.equal(s3.hint2Unlocked, false);

    const s6 = computeHintUnlockState({ wrongAttempts: 6, firstAttemptAt: twoHoursAgo, solvedAt: null }, baseMs);
    assert.equal(s6.hint2Unlocked, true);
    assert.equal(s6.hint3Unlocked, false);

    const s10 = computeHintUnlockState({ wrongAttempts: 10, firstAttemptAt: twoHoursAgo, solvedAt: null }, baseMs);
    assert.equal(s10.hint3Unlocked, true);
    assert.equal(s10.solutionUnlocked, false);

    const s24h = computeHintUnlockState({ wrongAttempts: 1, firstAttemptAt: twentyFiveHoursAgo, solvedAt: null }, baseMs);
    assert.equal(s24h.hint1Unlocked, true);
    assert.equal(s24h.hint2Unlocked, true);
    assert.equal(s24h.hint3Unlocked, true);
    assert.equal(s24h.solutionUnlocked, false);

    const sAc = computeHintUnlockState({ wrongAttempts: 0, firstAttemptAt: twoHoursAgo, solvedAt: twoHoursAgo }, baseMs);
    assert.equal(sAc.solutionUnlocked, true);
    assert.equal(sAc.hint3Unlocked, true);
  });

  await runTest('Khoa hoc: canRequestLiveReview kiem tra han Live, da xem video, >= 3 lan sai va moc 16h VN', () => {
    const beforeCutoffMs = Date.parse('2026-12-20T14:30:00+07:00');
    const afterCutoffMs = Date.parse('2026-12-20T16:15:00+07:00');
    const activeEnr = { status: 'approved' as const, liveExpiresAt: '2026-12-30T23:59:59+07:00' };
    const expiredEnr = { status: 'approved' as const, liveExpiresAt: '2026-12-10T23:59:59+07:00' };

    assert.equal(
      canRequestLiveReview({
        enrollment: expiredEnr,
        progress: { watchedVideoAt: '2026-12-19T00:00:00Z', wrongAttempts: 5, solvedAt: null },
        nowMs: beforeCutoffMs,
      }).allowed,
      false
    );

    assert.equal(
      canRequestLiveReview({
        enrollment: activeEnr,
        progress: { watchedVideoAt: null, wrongAttempts: 5, solvedAt: null },
        nowMs: beforeCutoffMs,
      }).allowed,
      false
    );

    assert.equal(
      canRequestLiveReview({
        enrollment: activeEnr,
        progress: { watchedVideoAt: '2026-12-19T00:00:00Z', wrongAttempts: 2, solvedAt: null },
        nowMs: beforeCutoffMs,
      }).allowed,
      false
    );

    const okBefore = canRequestLiveReview({
      enrollment: activeEnr,
      progress: { watchedVideoAt: '2026-12-19T00:00:00Z', wrongAttempts: 3, solvedAt: null },
      nowMs: beforeCutoffMs,
    });
    assert.equal(okBefore.allowed, true);
    assert.equal(okBefore.isAfterCutoffToday, false);

    const okAfter = canRequestLiveReview({
      enrollment: activeEnr,
      progress: { watchedVideoAt: '2026-12-19T00:00:00Z', wrongAttempts: 3, solvedAt: null },
      nowMs: afterCutoffMs,
    });
    assert.equal(okAfter.allowed, true);
    assert.equal(okAfter.isAfterCutoffToday, true);
  });

  await runTest('Khoa hoc: buildWeeklyZaloReport danh dau Hoc deu khi dat >= 3/3 buoi', () => {
    const txt = buildWeeklyZaloReport({
      courseTitle: 'Mức 1 - MG',
      studentName: 'Nguyễn Văn An',
      weekLabel: 'Tuần 2',
      completedSessionsInWeek: 3,
      solvedCount: 9,
      totalProblems: 36,
      liveActive: true,
    });
    assert.ok(txt.includes('Học đều (3/3 buổi/tuần)'));
    assert.ok(txt.includes('9/36 bài đạt AC'));
  });

  await runTest('Ma bai trung nhau: normalizeProblemCodeFromFilename chuan hoa ten file zip', () => {
    assert.equal(normalizeProblemCodeFromFilename('tong 2 so.zip'), 'TONG_2_SO');
    assert.equal(normalizeProblemCodeFromFilename('ANDANH.ZIP'), 'ANDANH');
    assert.equal(normalizeProblemCodeFromFilename('  bai 01  '), 'BAI_01');
  });

  await runTest('Ma bai trung nhau: getDuplicateProblemCodeSet & formatProblemDisplayCode', () => {
    const sampleTopics: Topic[] = [
      { id: 't1', name: 'CĐ1 : SNT', classId: 'c1', description: '', order: 1 },
      { id: 't2', name: 'DANG BAI SAP XEP', classId: 'c1', description: '', order: 2 },
    ];
    const sampleProblems: Problem[] = [
      createMockProblem({ id: 'p1', code: 'TONG', title: 'Tổng 1', topicId: 't1' }),
      createMockProblem({ id: 'p2', code: 'TONG', title: 'Tổng 2', topicId: 't2' }),
      createMockProblem({ id: 'p3', code: 'UNIQUE', title: 'Duy nhất', topicId: 't1' }),
      createMockProblem({ id: 'p4', code: 'ANDANH', title: 'Ẩn danh 1', topicId: 't2' }),
      createMockProblem({ id: 'p5', code: 'andanh', title: 'Ẩn danh 2', topicId: '' }),
    ];

    const dupes = getDuplicateProblemCodeSet(sampleProblems);
    assert.equal(dupes.has('TONG'), true);
    assert.equal(dupes.has('ANDANH'), true);
    assert.equal(dupes.has('UNIQUE'), false);

    assert.equal(
      formatProblemDisplayCode(sampleProblems[0], sampleTopics, { duplicateCodes: dupes }),
      'TONG (CĐ1 : SNT)'
    );
    assert.equal(
      formatProblemDisplayCode(sampleProblems[1], sampleTopics, { duplicateCodes: dupes }),
      'TONG (DANG BAI SAP XEP)'
    );
    assert.equal(
      formatProblemDisplayCode(sampleProblems[2], sampleTopics, { duplicateCodes: dupes }),
      'UNIQUE'
    );
    assert.equal(
      formatProblemDisplayCode(sampleProblems[4], sampleTopics, { duplicateCodes: dupes }),
      'andanh (Chưa gắn chủ đề)'
    );
    assert.equal(
      formatProblemDisplayCode(sampleProblems[2], sampleTopics, { alwaysShowTopic: true }),
      'UNIQUE (CĐ1 : SNT)'
    );
  });

  await runTest('Ma bai trung nhau: resolveProblemByRef uu tien ID truoc code', () => {
    const sampleProblems: Problem[] = [
      createMockProblem({ id: 'p1', code: 'TONG', title: 'Tổng 1', topicId: 't1' }),
      createMockProblem({ id: 'p2', code: 'TONG', title: 'Tổng 2', topicId: 't2' }),
    ];
    assert.equal(resolveProblemByRef('p2', sampleProblems)?.id, 'p2');
    assert.equal(resolveProblemByRef('TONG', sampleProblems)?.id, 'p1');
    assert.equal(resolveProblemByRef('tong', sampleProblems)?.id, 'p1');
    assert.equal(resolveProblemByRef('KHONG_CO', sampleProblems), undefined);
  });

  console.log('\n====================================================');
  console.log(`KET QUA: ${passedTests}/${totalTestsRun} TESTS PASS (100% THANH CONG)`);
  console.log('====================================================\n');
}

main().catch((err) => {
  console.error('\nLoi khi chay bo kiem thu:', err);
  process.exit(1);
});
