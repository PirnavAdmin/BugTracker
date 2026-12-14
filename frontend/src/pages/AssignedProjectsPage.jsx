import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderKanban, LoaderCircle } from "lucide-react";
import { fetchProjects } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { getProjectTeams, resolveUserId } from "@/lib/project-teams";
import { Card, CardContent } from "@/components/ui/card";
import EmptyState from "@/components/shared/EmptyState";
import { cn } from "@/lib/utils";

const getProjectStatus = (project) => project?.status || "Active";

const getProjectRole = (project, userId) => {
  const directMember = (project?.projectMembers || []).find(
    (member) => resolveUserId(member?.user || member?.userId || member) === userId
  );

  if (directMember?.role) {
    return directMember.role;
  }

  const teamMember = getProjectTeams(project).some((team) =>
    (team?.members || []).some((member) => resolveUserId(member) === userId)
  );

  return teamMember ? "Team member" : "Assigned member";
};

const statusClassName = {
  Active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  "On Hold": "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  Completed: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

const AssignedProjectsPage = () => {
  const { user } = useAuth();
  const userId = String(user?._id || user?.id || "");
  const { data: projects = [], isLoading, error } = useQuery({
    queryKey: ["projects", "assigned", userId],
    queryFn: fetchProjects,
    enabled: Boolean(userId),
  });

  const assignedProjects = useMemo(
    () => (Array.isArray(projects) ? projects : []),
    [projects]
  );

  if (isLoading) {
    return (
      <div className="grid min-h-[360px] place-items-center">
        <LoaderCircle className="h-6 w-6 animate-spin text-blue-600" aria-label="Loading projects" />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-rose-700 dark:text-rose-300">
          {error?.response?.data?.message || "Unable to load your projects."}
        </CardContent>
      </Card>
    );
  }

  if (!assignedProjects.length) {
    return (
      <EmptyState
        title="No projects assigned to you."
        description="Projects assigned to your account will appear here."
        icon={<FolderKanban className="h-5 w-5" />}
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Projects</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
          Your assigned projects
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {assignedProjects.length} project{assignedProjects.length === 1 ? "" : "s"} assigned to you.
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Assigned projects">
        {assignedProjects.map((project) => {
          const status = getProjectStatus(project);
          const manager = project?.projectManager?.name || project?.manager?.name || "Unassigned";
          const role = getProjectRole(project, userId);

          return (
            <Card key={project._id} className="border-slate-200/80 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800">
              <CardContent className="space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-sm font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                      {String(project?.name || "P").trim().charAt(0).toUpperCase()}
                    </div>
                    <h2 className="min-w-0 break-words text-lg font-semibold text-slate-950 dark:text-slate-100">
                      {project?.name || "Unnamed project"}
                    </h2>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", statusClassName[status] || statusClassName.Active)}>
                    {status}
                  </span>
                </div>
                <p className="min-h-10 text-sm leading-5 text-slate-600 dark:text-slate-400">
                  {project?.description || "No project description available."}
                </p>
                <dl className="grid gap-2 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Project Manager</dt>
                    <dd className="truncate font-medium text-slate-800 dark:text-slate-200">{manager}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Assigned Role</dt>
                    <dd className="font-medium text-slate-800 dark:text-slate-200">{role}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </main>
  );
};

export default AssignedProjectsPage;
