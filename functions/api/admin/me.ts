import type { AdminHandler } from '../../_lib/types';
import { json } from '../../_lib/http';

export const onRequestGet: AdminHandler = async ({ data }) => json({ admin: data.admin });
