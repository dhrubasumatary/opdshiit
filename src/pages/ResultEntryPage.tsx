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

export function ResultEntryPage() {
  const ctx = useQuery(api.users.getScreenContext, { screen: "resultEntry" });

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Result entry</h1>
          <p className="text-sm text-muted-foreground">
            Enter findings using rich text templates, save drafts, sign off, and print reports.
          </p>
        </div>
        {ctx && (
          <div className="flex items-center gap-2">
            <Badge variant="outline">Role: {ctx.role}</Badge>
            <Badge variant={ctx.canSignOff ? "success" : "secondary"}>
              {ctx.canSignOff
                ? "Can sign off reports"
                : "Cannot sign off (doctor only)"}
            </Badge>
          </div>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Templates, drafts, sign-off & report print</CardTitle>
          <CardDescription>Planned for Step 5</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            Lab staff will collect samples, pick an editable rich text template, enter results, and save drafts.
          </p>
          <p>
            Only active <strong className="text-foreground">doctor</strong> accounts can sign off reports. Admins can view this screen but cannot sign off.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
