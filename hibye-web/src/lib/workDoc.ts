// 업무 문서(견적·계약서)·거래처 접속정보 권한 판단 (메뉴는 lib/adminNav navFor)
import type { User } from './types';

// 관리자는 권한을 가진 것으로 봄 (서버 requireAuth와 같은 기준)
export const canWorkDoc = (user: Pick<User, 'user_role' | 'work_doc_access'>) =>
    user.user_role === 'admin' || Number(user.work_doc_access) === 1;

// 거래처 접속정보 권한 (업무 문서 권한과 별개, 관리자는 가진 것으로 봄)
export const canClientSecret = (user: Pick<User, 'user_role' | 'client_secret_access'>) =>
    user.user_role === 'admin' || Number(user.client_secret_access) === 1;
