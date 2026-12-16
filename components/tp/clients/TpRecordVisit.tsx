'use client';
/* Records a Client Details visit in the trainer's local recent list (TP-BG-12 interim). Renders nothing. */
import { useEffect } from 'react';
import { pushRecent } from '../../../lib/trainer-portal/recent';

export function TpRecordVisit({
  userId,
  workspaceId,
  clientId,
  name,
}: {
  userId: string;
  workspaceId: string;
  clientId: string;
  name: string;
}) {
  useEffect(() => {
    if (name) pushRecent(userId, workspaceId, { id: clientId, name });
  }, [userId, workspaceId, clientId, name]);
  return null;
}
