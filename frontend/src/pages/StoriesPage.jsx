import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BookOpen, Plus, Search } from "lucide-react";
import {
  createIssue,
  fetchProjects,
  fetchStories,
  updateIssue,
  uploadIssueAttachment,
} from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { ISSUE_STATUS } from "@/lib/issues";
import {
  ADMIN_PANEL_ROLES,
  ROLE_DEVELOPER,
  hasTaskStoryLeadAccess,
} from "@/lib/roles";
import StoryCard from "@/components/stories/StoryCard";
import StoryDetails from "@/components/stories/StoryDetails";
import IssueCreateDialog from "@/components/issues/IssueCreateDialog";
import EmptyState from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZES = [5, 10, 30, 50, 100];

const StoriesPage = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { storyId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { role } = useAuth();
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [projectId, setProjectId] = useState(searchParams.get("projectId") || "all");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const canCreateStory = ADMIN_PANEL_ROLES.includes(role) || hasTaskStoryLeadAccess(role);
  const shouldFadeOverdueStories = role === ROLE_DEVELOPER;
  const storyListPath = projectId === "all" ? "/stories" : `/stories?projectId=${encodeURIComponent(projectId)}`;

  useEffect(() => {
    const nextProjectId = searchParams.get("projectId") || "all";

    setProjectId((current) => (current === nextProjectId ? current : nextProjectId));
  }, [searchParams]);

  const { data: projects = [], isLoading: projectsLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });
  const {
    data: stories = [],
    isLoading: storiesLoading,
    error,
  } = useQuery({
    queryKey: ["stories", projectId, storyId ? "detail" : "list"],
    queryFn: () => fetchStories({ projectId, ...(storyId ? {} : { view: "list" }) }),
  });

  const filteredStories = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return stories;
    return stories.filter((story) =>
      [story.displayBugId, story.issueKey, story.title, story.projectId?.name]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [search, stories]);
  const selectedStory = useMemo(
    () =>
      stories.find(
        (story) =>
          String(story._id) === String(storyId) ||
          String(story.displayBugId || story.issueKey || "").toLowerCase() ===
            String(storyId).toLowerCase()
      ) || null,
    [stories, storyId]
  );
  const totalPages = Math.max(1, Math.ceil(filteredStories.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedStories = filteredStories.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const createMutation = useMutation({
    mutationFn: createIssue,
    onSuccess: async (story) => {
      setIsCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["stories"] });
      await queryClient.invalidateQueries({ queryKey: ["backlog"] });
      navigate(`/stories/${story._id}${projectId === "all" ? "" : `?projectId=${encodeURIComponent(projectId)}`}`);
    },
  });
  const completeStoryMutation = useMutation({
    mutationFn: updateIssue,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["stories"] });
      await queryClient.invalidateQueries({ queryKey: ["issues"] });
      await queryClient.invalidateQueries({ queryKey: ["backlog"] });
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      await queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
  const canCompleteStory = ADMIN_PANEL_ROLES.includes(role) || role === ROLE_DEVELOPER;

  if (error) {
    return (
      <div className="border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error.response?.data?.message || "Unable to load Stories."}
      </div>
    );
  }

  if (storyId && !storiesLoading && selectedStory) {
    return (
      <StoryDetails
        story={selectedStory}
        projects={projects}
        stories={stories}
        onBack={() => navigate(storyListPath)}
        onChanged={() => queryClient.invalidateQueries({ queryKey: ["stories"] })}
      />
    );
  }

  if (storyId && !storiesLoading && !selectedStory) {
    return (
      <EmptyState
        title="Story not found"
        description="This Story may have been removed or is outside your accessible projects."
        action={<Button onClick={() => navigate(storyListPath)}>Back to Stories</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-950">Stories</h1>
          <p className="mt-1 text-sm text-slate-500">
            Track delivery outcomes, then open a Story to work with its Tasks and Bugs.
          </p>
        </div>
        {canCreateStory ? (
          <Button onClick={() => setIsCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Story
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_240px]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
            placeholder="Search Stories"
            className="pl-9"
          />
        </label>
        <select
          aria-label="Filter Stories by project"
          value={projectId}
          disabled={projectsLoading}
          onChange={(event) => {
            const nextProjectId = event.target.value;
            setProjectId(nextProjectId);
            setPage(1);
            setSearchParams((currentParams) => {
              const nextParams = new URLSearchParams(currentParams);

              if (nextProjectId === "all") {
                nextParams.delete("projectId");
              } else {
                nextParams.set("projectId", nextProjectId);
              }

              return nextParams;
            }, { replace: true });
          }}
          className="field-select"
        >
          <option value="all">All projects</option>
          {projects.map((project) => (
            <option key={project._id} value={project._id}>{project.name}</option>
          ))}
        </select>
      </div>

      {projectsLoading || storiesLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-14 rounded-lg" />
          ))}
        </div>
      ) : filteredStories.length ? (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white/70 shadow-sm">
          <div className="grid min-w-[1270px] grid-cols-[90px_minmax(240px,1.6fr)_minmax(160px,1fr)_minmax(120px,0.8fr)_90px_110px_110px_130px_90px_minmax(150px,1fr)_104px] items-center gap-3 border-b border-slate-200 bg-slate-50/90 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
            <span>Story</span>
            <span>Summary</span>
            <span>Project</span>
            <span>Sprint</span>
            <span>Priority</span>
            <span>Status</span>
            <span>Estimate</span>
            <span>Progress</span>
            <span>Work</span>
            <span>Assignee</span>
            <span className="text-right">Action</span>
          </div>
          <div>
            {pagedStories.map((story) => (
              <StoryCard
                key={story._id}
                story={story}
                canComplete={canCompleteStory}
                isCompleting={
                  completeStoryMutation.isPending &&
                  String(completeStoryMutation.variables?.id || "") === String(story._id)
                }
                fadeWhenOverdue={shouldFadeOverdueStories}
                onClick={(item) =>
                  navigate(`/stories/${item._id}${projectId === "all" ? "" : `?projectId=${encodeURIComponent(projectId)}`}`)
                }
                onComplete={(item) =>
                  completeStoryMutation.mutate({
                    id: item._id,
                    payload: { status: ISSUE_STATUS.DONE },
                  })
                }
              />
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title={search ? "No Stories match this search" : "No Stories yet"}
          description={
            canCreateStory
              ? "Create a Story here, then schedule it from Sprint Planning."
              : "Stories in your accessible projects will appear here."
          }
        />
      )}

      {!storyId && !storiesLoading && filteredStories.length ? (
        <div className="flex flex-wrap items-center justify-end gap-3 text-sm text-slate-600">
          <span>Rows per page</span>
          <select aria-label="Stories per page" className="field-select w-24" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
          <span>{(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredStories.length)} of {filteredStories.length}</span>
          <Button type="button" size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
          <span>Page {currentPage} of {totalPages}</span>
          <Button type="button" size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next</Button>
        </div>
      ) : null}

      <IssueCreateDialog
        open={canCreateStory && isCreateOpen}
        onOpenChange={setIsCreateOpen}
        projects={projects}
        availableIssues={stories}
        defaultProjectId={projectId === "all" ? "" : projectId}
        defaultType="Story"
        allowedTypes={["Story"]}
        lockType
        showStoryPoints
        isPending={createMutation.isPending}
        onSubmit={(payload) => createMutation.mutateAsync(payload)}
        onUploadAttachment={uploadIssueAttachment}
      />
    </div>
  );
};

export default StoriesPage;
