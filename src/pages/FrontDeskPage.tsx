import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Badge } from "../components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";

export function FrontDeskPage() {
  const ctx = useQuery(api.users.getScreenContext, { screen: "frontDesk" });

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Front desk</h1>
          <p className="text-sm text-muted-foreground">
            Patient search, registration, billing, and receipt printing.
          </p>
        </div>
        {ctx && (
          <Badge variant="outline">
            Role check passed: {ctx.role}
          </Badge>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Patient search & registration</CardTitle>
            <CardDescription>Planned for Step 2</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Search by mobile, name, or UHID. Family members can share a mobile number.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Billing & receipt print</CardTitle>
            <CardDescription>Planned for Step 3</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Create bills for consults, tests, and packages with paise-safe totals and optional discount-hidden receipts.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
