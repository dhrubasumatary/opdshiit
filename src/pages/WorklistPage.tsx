import { useQuery } from "convex/react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";

export function WorklistPage() {
  const ctx = useQuery(api.users.getScreenContext, { screen: "worklist" });

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Worklist</h1>
          <p className="text-sm text-muted-foreground">
            Single list for lab and radiology orders, filtered by status, department, and IST date.
          </p>
        </div>
        {ctx && (
          <Badge variant="outline">
            Role check passed: {ctx.role}
          </Badge>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Orders worklist & sample collection</CardTitle>
          <CardDescription>Planned for Step 4</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3 text-sm text-muted-foreground">
          <p>
            Pending and completed orders will share this single list with filters by status, department, and business date.
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link to="/result-entry">Preview Result entry shell</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
