import { describe, expect, it } from 'vitest';
import { DEFAULT_CREST_CONFIG, NOVI_SAD_DEPARTMENTS, NOVI_SAD_FACULTIES } from '../../shared/noviSadData';
import {
  hasOnboardingInput,
  INITIAL_ONBOARDING_DEPARTMENT_ID,
  INITIAL_ONBOARDING_FACULTY_ID,
  INITIAL_ONBOARDING_STUDY_YEAR,
  type OnboardingDraftValues,
} from '../utils/onboardingCancel';

function makeDefaultDraft(): OnboardingDraftValues {
  return {
    username: '',
    facultyId: INITIAL_ONBOARDING_FACULTY_ID,
    departmentId: INITIAL_ONBOARDING_DEPARTMENT_ID,
    studyYear: INITIAL_ONBOARDING_STUDY_YEAR,
    customClanName: '',
    crestConfig: { ...DEFAULT_CREST_CONFIG },
  };
}

describe('Onboarding cancel dirty-state detection', () => {
  it('returns false when user has not entered or changed anything', () => {
    expect(hasOnboardingInput(makeDefaultDraft())).toBe(false);
  });

  it('returns true when username, clan name, faculty, department, studyYear, or crest changes', () => {
    expect(hasOnboardingInput({ ...makeDefaultDraft(), username: 'a' })).toBe(true);
    expect(hasOnboardingInput({ ...makeDefaultDraft(), customClanName: 'Legija' })).toBe(true);
    expect(hasOnboardingInput({ ...makeDefaultDraft(), studyYear: 2 })).toBe(true);

    const otherFaculty = NOVI_SAD_FACULTIES[1].id;
    const otherFacDept =
      NOVI_SAD_DEPARTMENTS.find((d) => d.facultyId === otherFaculty)?.id ?? '';
    expect(
      hasOnboardingInput({
        ...makeDefaultDraft(),
        facultyId: otherFaculty,
        departmentId: otherFacDept,
      }),
    ).toBe(true);

    const secondDeptSameFaculty = NOVI_SAD_DEPARTMENTS.filter(
      (d) => d.facultyId === INITIAL_ONBOARDING_FACULTY_ID,
    )[1];
    if (secondDeptSameFaculty) {
      expect(
        hasOnboardingInput({
          ...makeDefaultDraft(),
          departmentId: secondDeptSameFaculty.id,
        }),
      ).toBe(true);
    }

    expect(
      hasOnboardingInput({
        ...makeDefaultDraft(),
        crestConfig: { ...DEFAULT_CREST_CONFIG, primaryColor: '#123456' },
      }),
    ).toBe(true);
  });
});
