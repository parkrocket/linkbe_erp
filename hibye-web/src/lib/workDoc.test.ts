import { describe, expect, it } from 'vitest';
import { canClientSecret, canWorkDoc } from './workDoc';

describe('workDoc', () => {
    it('관리자·권한자·일반', () => {
        expect(canWorkDoc({ user_role: 'admin' })).toBe(true);
        expect(canWorkDoc({ user_role: 'member', work_doc_access: 1 })).toBe(true);
        expect(canWorkDoc({ user_role: 'member', work_doc_access: 0 })).toBe(false);
        expect(canWorkDoc({})).toBe(false);
    });

    it('거래처 접속정보 권한은 업무 문서 권한과 별개', () => {
        expect(canClientSecret({ user_role: 'admin' })).toBe(true);
        expect(canClientSecret({ user_role: 'member', client_secret_access: 1 })).toBe(true);
        expect(canClientSecret({ user_role: 'member', work_doc_access: 1 } as never)).toBe(false);
    });
});
