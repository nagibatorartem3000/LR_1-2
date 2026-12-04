export interface House {
  id: number; external_id?: string; address: string;
  company_id?: number; company_name?: string;
  area?: number; apartments?: number; entrances?: number; floors?: number;
  contact_person?: string; phone?: string; comment?: string;
  status: string; created_at?: string;
  meetings_count?: number;
}

export interface Meeting {
  id: number; title: string; house_id: number; house_address: string;
  type_id?: number; type_name?: string; date: string; time?: string;
  company_name?: string; cost: number; accrued: number; received: number; debt: number;
  comment?: string; responsible_id?: number; responsible_name?: string;
  status: string; result?: string; result_note?: string; archived: boolean;
  employees: { id: number; name: string; role: string }[];
  payments?: Payment[]; tasks?: TaskItem[]; logs?: LogItem[];
}

export interface Employee {
  id: number; full_name: string; phone?: string; position?: string;
  comment?: string; active: boolean; created_at?: string;
  meetings_count?: number; tasks_done?: number; tasks_open?: number; rewards?: number;
  stats?: any;
}

export interface TaskItem {
  id: number; title: string; description?: string;
  house_id?: number; house_address?: string; meeting_id?: number;
  assignee_id?: number; assignee_name?: string;
  due_date?: string; completed_at?: string;
  status: string; priority: string; reward: number;
  comment?: string; created_by?: string; created_at?: string;
}

export interface Payment { id: number; amount: number; paid_at: string; comment?: string; }
export interface LogItem { id: number; action: string; description: string; user?: string; created: string; }

export interface Dashboard {
  stats: {
    meetings_total: number; meetings_success: number; meetings_failure: number;
    conversion: number; houses_total: number; houses_active: number;
    meetings_active: number; tasks_open: number;
    accrued: number; received: number; debt: number;
    month_earnings: number; year_earnings: number; rewards: number; net: number;
    tax_rate: number;
  };
  charts: any;
  recent: LogItem[];
}
