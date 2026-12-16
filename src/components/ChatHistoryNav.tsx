import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Menu,
  MoreVertical,
  Pencil,
  Trash2,
  Pin,
  PinOff,
  MessageSquare,
  SquarePen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ChatSession } from "@/lib/chatHistory";
import { Search } from "lucide-react";

interface ChatHistoryNavProps {
  sessions: ChatSession[];
  currentSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onRenameSession: (sessionId: string, newTitle: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onTogglePin: (sessionId: string) => void;
}

export function ChatHistoryNav({
  sessions,
  currentSessionId,
  onSelectSession,
  onNewChat,
  onRenameSession,
  onDeleteSession,
  onTogglePin,
}: ChatHistoryNavProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();

  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(query)
  );

  const sortedSessions = [...filteredSessions].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return b.updatedAt.getTime() - a.updatedAt.getTime();
  });

  const handleStartEdit = (session: ChatSession) => {
    setEditingId(session.id);
    setEditTitle(session.title);
  };

  const handleSaveEdit = (sessionId: string) => {
    if (editTitle.trim()) {
      onRenameSession(sessionId, editTitle.trim());
    }
    setEditingId(null);
    setEditTitle("");
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
  };

  const handleDeleteClick = (sessionId: string) => {
    setDeleteConfirmId(sessionId);
  };

  const handleConfirmDelete = () => {
    if (deleteConfirmId) {
      onDeleteSession(deleteConfirmId);
      setDeleteConfirmId(null);
    }
  };

  return (
    <>
      <div
        className={cn(
          "h-screen bg-card/30 backdrop-blur-sm border-r border-border/50 transition-all duration-300 flex flex-col",
          isCollapsed ? "w-16" : "w-80"
        )}
      >
        {/* Encabezado */}
        <div className="p-4 border-b border-border/50 flex items-center justify-between gap-2">
          {!isCollapsed ? (
            <div className="flex items-center gap-3">
              <div className="relative inline-flex items-center justify-center flex-shrink-0">
                {/* Ollama icon */}
                <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center border border-border/20">
                  <img
                    src="/ollama-icon.png"
                    alt="Ollama"
                    className="h-7 w-auto filter brightness-0"
                  />
                </div>
                {/* Message square positioned to look like it's coming from the icon */}
                <div className="absolute -right-2 -top-2 w-5 h-5 bg-white rounded-full flex items-center justify-center">
                  <MessageSquare className="w-3 h-3 text-primary" />
                </div>
              </div>
              <div className="flex flex-col min-w-0">
                <h2 className="text-sm font-semibold text-foreground truncate">
                  Simple Ollama Chat
                </h2>
              </div>
            </div>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => setIsCollapsed(false)}
                  className="group relative inline-flex items-center justify-center mx-auto cursor-e-resize z-50"
                >
                  {/* Logo - visible by default, hidden on hover */}
                  <div className="relative inline-flex items-center justify-center group-hover:opacity-0 transition-opacity">
                    {/* Ollama icon */}
                    <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center border border-border/20">
                      <img
                        src="/ollama-icon.png"
                        alt="Ollama"
                        className="h-7 w-auto filter brightness-0"
                      />
                    </div>
                    {/* Message square positioned to look like it's coming from the icon */}
                    <div className="absolute -right-1 -top-1 w-4 h-4 bg-white rounded-full flex items-center justify-center">
                      <MessageSquare className="w-2.5 h-2.5 text-primary" />
                    </div>
                  </div>
                  {/* Menu icon - hidden by default, visible on hover */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Menu className="w-5 h-5 text-primary" />
                  </div>
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="z-[100]">
                <p>Abrir barra lateral</p>
              </TooltipContent>
            </Tooltip>
          )}
          {!isCollapsed && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsCollapsed(!isCollapsed)}
                  className="hover:bg-transparent hover:text-primary flex-shrink-0"
                >
                  <Menu className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" className="z-[100]">
                <p>Contraer barra lateral</p>
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Botón de nuevo chat */}
        <div className="p-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                onClick={onNewChat}
                variant="outline"
                className={cn(
                  "w-full h-9 border-border/50 hover:bg-transparent hover:border-primary hover:text-primary",
                  isCollapsed && "px-0"
                )}
              >
                <SquarePen className="w-4 h-4" />
                {!isCollapsed && <span className="ml-2 text-sm">Nuevo chat</span>}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right" className="z-[100]">
              <p>Iniciar un chat nuevo</p>
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Buscador de chats */}
        {!isCollapsed && sessions.length > 0 && (
          <div className="p-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar chats..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 h-8 text-sm border-border/50"
              />
            </div>
          </div>
        )}

        {/* Lista de chats */}
        <div className="flex-1 overflow-y-auto px-2">
          {filteredSessions.length === 0 && !isCollapsed && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <p className="text-sm text-muted-foreground">
                {sessions.length === 0
                  ? "No hay chats todavía"
                  : `No se encontraron chats con "${search}"`}
              </p>
              {sessions.length === 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onNewChat}
                  className="mt-3 h-8 px-3 text-xs"
                >
                  <SquarePen className="w-3 h-3 mr-1" /> Nuevo chat
                </Button>
              )}
            </div>
          )}
          {sortedSessions.map((session) => (
            <div
              key={session.id}
              className={cn(
                "group relative mb-1 rounded-md transition-colors border border-transparent",
                currentSessionId === session.id
                  ? "bg-primary/10 border-primary/50"
                  : "hover:border-primary/50"
              )}
            >
              {editingId === session.id ? (
                <div className="p-2">
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleSaveEdit(session.id);
                      } else if (e.key === "Escape") {
                        handleCancelEdit();
                      }
                    }}
                    onBlur={() => handleSaveEdit(session.id)}
                    autoFocus
                    className="h-8 text-sm"
                  />
                </div>
              ) : (
                <div className="flex items-center">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => onSelectSession(session.id)}
                        className={cn(
                          "flex-1 text-left px-3 py-2 rounded-md transition-colors min-w-0",
                          isCollapsed ? "justify-center" : ""
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {session.isPinned && !isCollapsed && (
                            <Pin className="w-3 h-3 text-primary flex-shrink-0" />
                          )}
                          <MessageSquare className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                          {!isCollapsed && (
                            <>
                              <span className="text-sm truncate flex-1 block overflow-hidden text-ellipsis whitespace-nowrap">
                                {session.title}
                              </span>
                              <span
                                className="text-[10px] text-muted-foreground/60 whitespace-nowrap flex-shrink-0 ml-1"
                                title={`${session.messages.length} mensaje(s)`}
                              >
                                {session.messages.length}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </TooltipTrigger>
                    {isCollapsed && (
                      <TooltipContent side="right">
                        <div className="flex items-center gap-2">
                          {session.isPinned && (
                            <Pin className="w-3 h-3 text-primary" />
                          )}
                          <p className="max-w-xs truncate">{session.title}</p>
                        </div>
                      </TooltipContent>
                    )}
                  </Tooltip>

                  {!isCollapsed && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="opacity-0 group-hover:opacity-100 h-8 w-8 mr-1 hover:bg-transparent hover:text-foreground transition-colors"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="border-border/50">
                        <DropdownMenuItem
                          onClick={() => handleStartEdit(session)}
                        >
                          <Pencil className="w-4 h-4 mr-2" />
                          Renombrar
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => onTogglePin(session.id)}
                        >
                          {session.isPinned ? (
                            <>
                              <PinOff className="w-4 h-4 mr-2" />
                              Desfijar
                            </>
                          ) : (
                            <>
                              <Pin className="w-4 h-4 mr-2" />
                              Fijar
                            </>
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleDeleteClick(session.id)}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive focus:text-destructive"
                        >
                          <Trash2 className="w-4 h-4 mr-2" />
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Diálogo de confirmación de eliminación */}
      <AlertDialog
        open={deleteConfirmId !== null}
        onOpenChange={(open) => !open && setDeleteConfirmId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar chat</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Seguro que quieres eliminar este chat? Esta acción no se puede
              deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive hover:bg-destructive/90"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
