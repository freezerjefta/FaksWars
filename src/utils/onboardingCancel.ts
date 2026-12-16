import {
  DEFAULT_CREST_CONFIG,
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type { CrestConfig, StudyYear } from '../../shared/types';

export const INITIAL_ONBOARDING_FACULTY_ID = NOVI_SAD_FACULTIES[0].id;
export const INITIAL_ONBOARDING_DEPARTMENT_ID =
  NOVI_SAD_DEPARTMENTS.find((d) => d.facultyId === INITIAL_ONBOARDING_FACULTY_ID)?.id ?? '';
export const INITIAL_ONBOARDING_STUDY_YEAR: StudyYear = 1;

export interface OnboardingDraftValues {
  username: string;
  facultyId: string;
  departmentId: string;
  studyYear: StudyYear;
  customClanName: string;
  crestConfig: CrestConfig;
}

export function isCrestConfigModified(crestConfig: CrestConfig): boolean {
  return (
    crestConfig.shield !== DEFAULT_CREST_CONFIG.shield ||
    crestConfig.primaryColor !== DEFAULT_CREST_CONFIG.primaryColor ||
    crestConfig.secondaryColor !== DEFAULT_CREST_CONFIG.secondaryColor ||
    crestConfig.borderColor !== DEFAULT_CREST_CONFIG.borderColor ||
    crestConfig.pattern !== DEFAULT_CREST_CONFIG.pattern ||
    crestConfig.finish !== DEFAULT_CREST_CONFIG.finish ||
    crestConfig.emblem !== DEFAULT_CREST_CONFIG.emblem
  );
}

export function hasOnboardingInput(draft: OnboardingDraftValues): boolean {
  return (
    draft.username.length > 0 ||
    draft.facultyId !== INITIAL_ONBOARDING_FACULTY_ID ||
    draft.departmentId !== INITIAL_ONBOARDING_DEPARTMENT_ID ||
    draft.studyYear !== INITIAL_ONBOARDING_STUDY_YEAR ||
    draft.customClanName.length > 0 ||
    isCrestConfigModified(draft.crestConfig)
  );
}
