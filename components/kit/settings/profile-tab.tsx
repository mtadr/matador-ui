'use client';

import Image from 'next/image';
import profile from '@/components/kit/profile.png';
import { useSession } from '@/components/kit/use-session';
import { MEMBER_NAME } from '@/components/kit/user-menu';
import { Card, CardContent } from '@/components/ui/card';

export function ProfileTab() {
  const session = useSession();
  return (
    <Card className="max-w-2xl">
      <CardContent className="space-y-4 p-6">
        <div>
          <h2 className="text-lg font-medium tracking-tight">Profile</h2>
          <p className="text-sm text-muted-foreground">The email you signed in with. It stays in this browser.</p>
        </div>
        <div className="flex items-center gap-4">
          <Image src={profile} alt="" width={64} height={64} className="rounded-[22%]" unoptimized />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-medium">{MEMBER_NAME}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{session?.email}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
