import { redirect } from 'next/navigation';
import { getCurrentUser, loginPath } from './auth';
import { can, type MenuKey } from './perms';
import type { User } from './types';

// 메뉴 화면(서버) 공통 — 로그인 확인 후 그 메뉴 권한. 보기 권한이 없으면 null → 화면은 <NoPermission menu=… />
// layout은 화면을 옮겨도 다시 그려지지 않아(Next) 각 page가 부름. canEdit=false면 저장·삭제 버튼을 숨김(서버도 막음)
export async function requireMenuPage(key: MenuKey): Promise<{ user: User; canEdit: boolean } | null> {
    const user = await getCurrentUser();
    if (!user) redirect(await loginPath('/'));
    if (!can(user.perms, key)) return null;
    return { user, canEdit: can(user.perms, key, 'edit') };
}
