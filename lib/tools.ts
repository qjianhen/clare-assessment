import fs from "fs";
import path from "path";

// --- Types ---

interface Tenant {
  name: string;
  email: string;
  phone: string;
  lease_start: string;
  lease_end: string;
}

interface Unit {
  unit_id: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  type: string;
  bedrooms: number;
  bathrooms: number;
  sqft: number;
  monthly_rent: number;
  status: string;
  tenant: Tenant | null;
  rent_status: string;
  last_payment_date: string | null;
  last_payment_amount: number | null;
  outstanding_balance: number;
}

interface Ticket {
  ticket_id: string;
  unit_id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  created_at: string;
  assigned_vendor: string | null;
  notes: string;
}

interface MockData {
  units: Unit[];
  tickets: Ticket[];
  billing: {
    account_id: string;
    plan: string;
    billing_cycle: string;
    next_billing_date: string;
    monthly_amount: number;
    payment_method: string;
    status: string;
    trial_used: boolean;
  };
}

function loadMockData(): MockData {
  const filePath = path.join(process.cwd(), "data", "mock-units.json");
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as MockData;
}

// --- Tool Implementations ---

export function lookup_unit(args: { unit_id?: string; tenant_name?: string }) {
  const { units } = loadMockData();

  let unit: Unit | undefined;

  if (args.unit_id) {
    unit = units.find((u) => u.unit_id.toLowerCase() === args.unit_id!.toLowerCase());
  } else if (args.tenant_name) {
    const query = args.tenant_name.toLowerCase();
    unit = units.find((u) => u.tenant?.name.toLowerCase().includes(query));
  }

  if (!unit) {
    return { found: false, message: "No unit found matching the provided details." };
  }

  return {
    found: true,
    unit_id: unit.unit_id,
    address: `${unit.address}, ${unit.city}, ${unit.state} ${unit.zip}`,
    type: unit.type,
    bedrooms: unit.bedrooms,
    bathrooms: unit.bathrooms,
    sqft: unit.sqft,
    monthly_rent: unit.monthly_rent,
    status: unit.status,
    tenant: unit.tenant
      ? {
          name: unit.tenant.name,
          email: unit.tenant.email,
          phone: unit.tenant.phone,
          lease_start: unit.tenant.lease_start,
          lease_end: unit.tenant.lease_end,
        }
      : null,
    rent_status: unit.rent_status,
    last_payment_date: unit.last_payment_date,
    last_payment_amount: unit.last_payment_amount,
    outstanding_balance: unit.outstanding_balance,
  };
}

export function create_ticket(args: {
  unit_id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high";
}) {
  const { units } = loadMockData();
  const unitExists = units.some((u) => u.unit_id.toLowerCase() === args.unit_id.toLowerCase());

  if (!unitExists) {
    return { success: false, message: `Unit ${args.unit_id} not found. Please verify the unit ID.` };
  }

  // Generate a mock ticket ID
  const ticketId = `TKT-${Math.floor(5100 + Math.random() * 900)}`;
  const today = new Date().toISOString().split("T")[0];

  return {
    success: true,
    ticket_id: ticketId,
    unit_id: args.unit_id,
    title: args.title,
    priority: args.priority,
    status: "open",
    created_at: today,
    message: `Ticket ${ticketId} created successfully. Our team will review it shortly.`,
  };
}

export function check_billing_status() {
  const { billing } = loadMockData();
  return {
    plan: billing.plan,
    billing_cycle: billing.billing_cycle,
    next_billing_date: billing.next_billing_date,
    monthly_amount: billing.monthly_amount,
    payment_method: billing.payment_method,
    status: billing.status,
  };
}

// --- OpenAI Tool Definitions ---

export const TOOL_DEFINITIONS = [
  {
    type: "function" as const,
    function: {
      name: "lookup_unit",
      description:
        "Look up a rental unit by unit ID or tenant name. Returns unit details, tenant info, rent status, and outstanding balance. Use this when the user asks about a specific property, unit, or tenant.",
      parameters: {
        type: "object",
        properties: {
          unit_id: {
            type: "string",
            description: "The unit ID (e.g. U-1001). Use this if the user provides a unit ID.",
          },
          tenant_name: {
            type: "string",
            description: "The tenant's full or partial name. Use this if the user mentions a tenant name.",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "create_ticket",
      description:
        "Create a new maintenance or support ticket for a unit. Use this when the user wants to report an issue or request maintenance.",
      parameters: {
        type: "object",
        properties: {
          unit_id: {
            type: "string",
            description: "The unit ID for which to create the ticket (e.g. U-1001).",
          },
          title: {
            type: "string",
            description: "Short title for the issue (e.g. 'Leaking pipe under kitchen sink').",
          },
          description: {
            type: "string",
            description: "Detailed description of the problem.",
          },
          priority: {
            type: "string",
            enum: ["low", "medium", "high"],
            description:
              "Priority level. Use 'high' for safety issues or anything affecting habitability. 'medium' for functional issues. 'low' for cosmetic problems.",
          },
        },
        required: ["unit_id", "title", "description", "priority"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "check_billing_status",
      description:
        "Check the current billing plan, payment method, next billing date, and subscription status for the PropertyPro account.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
      },
    },
  },
];

// --- Tool Dispatcher ---

export function dispatchTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case "lookup_unit":
      return lookup_unit(args as { unit_id?: string; tenant_name?: string });
    case "create_ticket":
      return create_ticket(args as { unit_id: string; title: string; description: string; priority: "low" | "medium" | "high" });
    case "check_billing_status":
      return check_billing_status();
    default:
      return { error: `Unknown tool: ${name}` };
  }
}
