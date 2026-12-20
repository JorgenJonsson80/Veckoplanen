import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { User, Home, Key, ArrowLeft, Pencil, Trash2, Copy, Check, X, TriangleAlert } from 'lucide-react'
import FirstRunSetup from './FirstRunSetup'
import { generateRoomCode, isValidRoomCode, normalizeRoomCode, ROOM_CODE_LENGTH } from '../utils/roomCode'
import type { Session } from '../types'

interface SupabaseRoom {
  id: string
  code: string
  created_by: string | null
  name: string | null
}

interface Props {
  onStart: (sess: Session) => void
  onCancel?: () => void
  initialJoinCode: string | null
  recentRooms?: Session[]
  recentRoomsKey?: string | null
  userId?: string | null
  defaultName?: string
  // True when this browser hasn't been used with the app before. That doesn't
  // mean the account is new: it may already have rooms from another device.
  isFirstTime?: boolean
}

async function findUniqueCode(): Promise<string> {
  if (!supabase) return generateRoomCode()
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateRoomCode()
    const { data } = await supabase.from('veckoplanen_rooms').select('code').eq('code', code).maybeSingle()
    if (!data) return code
  }
  return generateRoomCode()
}

const MODE_OPTIONS = [
  { key: 'solo', icon: User, label: 'Eget (bara för mig)', desc: 'Ingen delning – perfekt om du planerar ensam.' },
  { key: 'create', icon: Home, label: 'Skapa familjerum', desc: 'Dela med partner eller familj via en rumskod.' },
  { key: 'join', icon: Key, label: 'Gå med i rum', desc: 'Du har fått en kod av en familjemedlem.' },
] as const

export default function RoomSetup({ onStart, onCancel, initialJoinCode, recentRooms = [], recentRoomsKey = null, userId, defaultName = '', isFirstTime = false }: Props) {
  const [mode, setMode] = useState<'solo' | 'create' | 'join' | null>(initialJoinCode ? 'join' : null)
  const [recent, setRecent] = useState(recentRooms)
  const [name, setName] = useState(defaultName)
  const [roomName, setRoomName] = useState('')
  const [joinCode, setJoinCode] = useState(initialJoinCode || '')
  const [generatedCode, setGeneratedCode] = useState('')
  const [codeChecking, setCodeChecking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')

  const [allRooms, setAllRooms] = useState<SupabaseRoom[]>([])
  const [roomsLoading, setRoomsLoading] = useState(true)
  const [roomsError, setRoomsError] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [openingRoom, setOpeningRoom] = useState<SupabaseRoom | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const loadRooms = useCallback(async () => {
    if (!supabase) { setRoomsLoading(false); return }
    setRoomsLoading(true)
    const { data, error } = await supabase
      .from('veckoplanen_rooms')
      .select('id, code, created_by, name')
    if (error) console.error('Kunde inte hämta rum:', error)
    setRoomsError(!!error)
    setAllRooms(data ?? [])
    setRoomsLoading(false)
  }, [])

  useEffect(() => { loadRooms() }, [loadRooms])

  useEffect(() => {
    if (mode !== 'create') return
    setCodeChecking(true)
    findUniqueCode().then(code => { setGeneratedCode(code); setCodeChecking(false) })
  }, [mode])

  function copyCode() {
    navigator.clipboard.writeText(generatedCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })
  }

  function handleSelectRoom(room: SupabaseRoom) {
    const cached = recent.find(r => r.roomCode === room.code)
    if (cached) { onStart({ ...cached, roomName: room.name }); return }
    setOpeningRoom(room)
    setErr('')
  }

  function handleOpenRoom() {
    if (!openingRoom) return
    if (!name.trim()) { setErr('Ange ditt namn.'); return }
    const isCreator = openingRoom.created_by === userId
    onStart({ name: name.trim(), roomCode: openingRoom.code, roomName: openingRoom.name, mode: isCreator ? 'create' : 'join' })
  }

  async function handleDeleteRoom(room: SupabaseRoom) {
    if (!supabase) return
    await supabase.from('veckoplanen_room_members').delete().eq('room_id', room.id)
    await supabase.from('veckoplanen_rooms').delete().eq('id', room.id)
    setAllRooms(prev => prev.filter(r => r.id !== room.id))
    const updated = recent.filter(r => r.roomCode !== room.code)
    setRecent(updated)
    if (recentRoomsKey) localStorage.setItem(recentRoomsKey, JSON.stringify(updated))
    setConfirmDeleteId(null)
  }

  function startRename(room: SupabaseRoom) {
    setRenamingId(room.id)
    setRenameValue(room.name ?? '')
  }

  async function handleSaveRename(room: SupabaseRoom) {
    const trimmed = renameValue.trim()
    setRenamingId(null)
    if (trimmed === (room.name ?? '')) return
    setAllRooms(prev => prev.map(r => r.id === room.id ? { ...r, name: trimmed || null } : r))
    if (!supabase) return
    await supabase.from('veckoplanen_rooms').update({ name: trimmed || null }).eq('id', room.id)
  }

  function handleStart() {
    setErr('')
    if (!name.trim()) { setErr('Ange ditt namn.'); return }
    if (mode === 'join') {
      const code = normalizeRoomCode(joinCode)
      if (!isValidRoomCode(code)) { setErr(`Rumskoden måste vara ${ROOM_CODE_LENGTH} tecken och bara innehålla giltiga tecken.`); return }
      onStart({ name: name.trim(), roomCode: code, mode })
    } else if (mode === 'create') {
      if (!generatedCode) { setErr('Väntar på rumskod...'); return }
      if (!roomName.trim()) { setErr('Ange ett namn för rummet.'); return }
      onStart({ name: name.trim(), roomCode: generatedCode, roomName: roomName.trim(), mode })
    } else {
      if (!roomName.trim()) { setErr('Ange ett namn för rummet.'); return }
      onStart({ name: name.trim(), roomCode: generateRoomCode(), roomName: roomName.trim(), mode: 'solo' })
    }
  }

  const inputCls = 'w-full px-3 py-2.5 border-2 border-border rounded-lg text-base mb-4 box-border font-[inherit]'
  const labelCls = 'block font-semibold text-primary text-sm mb-1.5'
  const roomRowCls = 'flex items-center flex-1 px-3.5 py-2.5 bg-bg border border-border rounded-xl cursor-pointer gap-2.5 text-left'

  if (isFirstTime && roomsLoading) {
    return (
      <div className="min-h-screen bg-bg max-w-150 mx-auto flex items-center justify-center">
        <p className="text-primary font-serif text-lg">Laddar...</p>
      </div>
    )
  }
  if (isFirstTime && !roomsError && allRooms.length === 0) {
    return <FirstRunSetup onStart={onStart} initialJoinCode={initialJoinCode} defaultName={defaultName} />
  }

  if (openingRoom) {
    const isCreator = openingRoom.created_by === userId
    return (
      <div className="min-h-screen bg-bg flex flex-col items-center justify-center p-6">
        <div className="bg-surface rounded-2xl p-8 w-full max-w-sm shadow-[0_4px_20px_rgba(45,80,22,0.12)]">
          <h1 className="font-serif text-primary text-[28px] text-center mb-2">Veckoplanen</h1>
          <p className="text-secondary text-center mb-6 text-[15px] flex items-center justify-center gap-1.5">
            {isCreator ? <Home size={16} /> : <Key size={16} />} Öppnar rummet{' '}
            <span className="font-bold text-primary">{openingRoom.name || openingRoom.code}</span>
          </p>
          <label className={labelCls}>Ditt namn</label>
          <input
            className={inputCls}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="t.ex. Erik"
            autoFocus
            onKeyDown={e => e.key === 'Enter' && handleOpenRoom()}
          />
          {err && <p className="text-error text-sm mb-2">{err}</p>}
          <button
            className="w-full py-3.5 bg-primary text-white border-0 rounded-xl text-[17px] font-semibold cursor-pointer font-serif mb-2"
            onClick={handleOpenRoom}
          >
            Öppna rum
          </button>
          <button
            className="w-full py-2 bg-transparent border-0 text-secondary text-sm cursor-pointer underline flex items-center justify-center gap-1"
            onClick={() => { setOpeningRoom(null); setErr('') }}
          >
            <ArrowLeft size={14} /> Tillbaka
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-bg flex flex-col items-center justify-center p-6">
      <div className="bg-surface rounded-2xl p-8 w-full max-w-sm shadow-[0_4px_20px_rgba(45,80,22,0.12)]">
        {onCancel && (
          <button
            className="bg-transparent border-0 text-secondary text-sm cursor-pointer underline mb-4 flex items-center gap-1"
            onClick={onCancel}
          >
            <ArrowLeft size={14} /> Tillbaka
          </button>
        )}
        <h1 className="font-serif text-primary text-[28px] text-center mb-2">Veckoplanen</h1>
        <p className="text-secondary text-center mb-7 text-[15px]">Din familjens matsedel och handlingslista</p>

        {(roomsLoading || roomsError || allRooms.length > 0) && (
          <div className="mb-5">
            <p className="text-secondary text-xs font-bold mb-2 tracking-[0.5px] uppercase">Dina rum</p>
            {roomsLoading ? (
              <p className="text-secondary text-sm py-2">Laddar rum...</p>
            ) : roomsError ? (
              <div className="text-sm text-warning py-1">
                <p className="m-0 mb-2 flex items-center gap-1.5"><TriangleAlert size={14} className="shrink-0" /> Kunde inte hämta dina rum.</p>
                <button onClick={loadRooms} className="px-3 py-1.5 bg-bg border border-border rounded-lg text-primary text-sm cursor-pointer font-[inherit]">Försök igen</button>
              </div>
            ) : (
              allRooms.map(room => {
                const isOwner = room.created_by === userId
                const isConfirming = confirmDeleteId === room.id
                const isRenaming = renamingId === room.id

                if (isRenaming) {
                  return (
                    <div key={room.id} className="flex items-center gap-1.5 mb-1.5">
                      <input
                        className="flex-1 px-3.5 py-2.5 bg-surface border-2 border-primary rounded-xl text-[15px] box-border font-[inherit]"
                        value={renameValue}
                        onChange={e => setRenameValue(e.target.value)}
                        placeholder="t.ex. Familjen Andersson"
                        autoFocus
                        onKeyDown={e => e.key === 'Enter' && handleSaveRename(room)}
                      />
                      <button
                        onClick={() => handleSaveRename(room)}
                        className="shrink-0 h-9 px-3 bg-primary text-white border-0 rounded-lg text-sm cursor-pointer font-semibold"
                      >Spara</button>
                      <button
                        onClick={() => setRenamingId(null)}
                        className="shrink-0 w-9 h-9 bg-surface border border-border-muted rounded-lg text-text-muted cursor-pointer flex items-center justify-center"
                      ><X size={16} /></button>
                    </div>
                  )
                }

                return (
                  <div key={room.id} className="flex items-center gap-1.5 mb-1.5">
                    <button className={roomRowCls} onClick={() => { setConfirmDeleteId(null); handleSelectRoom(room) }}>
                      <span className="text-primary">{isOwner ? <Home size={20} /> : <Key size={20} />}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-primary font-semibold text-[15px] truncate">{room.name || room.code}</span>
                        {room.name && <span className="block font-mono text-secondary text-xs tracking-[0.5px]">{room.code}</span>}
                      </span>
                      <span className="text-xs text-text-muted shrink-0">{isOwner ? 'Ditt rum' : 'Gick med'}</span>
                    </button>
                    <button
                      onClick={() => startRename(room)}
                      className="shrink-0 w-8 h-8 bg-surface border border-border-muted rounded-lg text-text-muted cursor-pointer flex items-center justify-center"
                      title="Namnge rum"
                    ><Pencil size={14} /></button>
                    {isOwner && (
                      isConfirming ? (
                        <>
                          <button
                            onClick={() => handleDeleteRoom(room)}
                            className="shrink-0 h-8 px-2 bg-error text-white border-0 rounded-lg text-xs cursor-pointer font-semibold"
                          >Radera</button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="shrink-0 w-8 h-8 bg-surface border border-border-muted rounded-lg text-text-muted cursor-pointer flex items-center justify-center"
                          ><X size={16} /></button>
                        </>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(room.id)}
                          className="shrink-0 w-8 h-8 bg-surface border border-border-muted rounded-lg text-text-muted cursor-pointer flex items-center justify-center"
                          title="Radera rum"
                        ><Trash2 size={14} /></button>
                      )
                    )}
                  </div>
                )
              })
            )}
            <div className="border-t border-border-muted my-4" />
          </div>
        )}

        <div className="mb-5">
          {MODE_OPTIONS.map(({ key, icon: Icon, label, desc }) => (
            <button
              key={key}
              onClick={() => { setMode(key); setErr(''); setConfirmDeleteId(null) }}
              className={`flex flex-col gap-0.5 w-full px-4 py-3.5 mb-2.5 border-2 border-primary rounded-xl text-base cursor-pointer text-left ${mode === key ? 'bg-primary text-white' : 'bg-surface text-primary'}`}
            >
              <span className="flex items-center gap-2"><Icon size={18} /> {label}</span>
              <span className={`text-xs font-normal ${mode === key ? 'opacity-80' : 'opacity-55'}`}>{desc}</span>
            </button>
          ))}
        </div>

        {mode && (
          <>
            <label className={labelCls}>Ditt namn</label>
            <input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder="t.ex. Erik" onKeyDown={e => e.key === 'Enter' && handleStart()} autoFocus />

            {(mode === 'create' || mode === 'solo') && (
              <>
                <label className={labelCls}>Rummets namn</label>
                <input
                  className={inputCls}
                  value={roomName}
                  onChange={e => setRoomName(e.target.value)}
                  placeholder={mode === 'create' ? 't.ex. Familjen Andersson' : 't.ex. Mina veckor'}
                  onKeyDown={e => e.key === 'Enter' && handleStart()}
                />
              </>
            )}

            {mode === 'create' && (
              <>
                <p className="text-text text-sm mb-2">Dela den här koden med din familj:</p>
                {codeChecking ? (
                  <p className="text-secondary text-sm mb-2">Skapar rumskod...</p>
                ) : (
                  <div className="bg-bg border-2 border-dashed border-secondary rounded-xl p-3.5 text-center mb-4">
                    <div className="font-mono text-[28px] font-bold text-primary tracking-[4px]">{generatedCode}</div>
                    <button className="bg-transparent border-0 text-secondary text-sm cursor-pointer mt-1.5 underline inline-flex items-center gap-1" onClick={copyCode}>
                      {copied ? <><Check size={14} /> Kopierad!</> : <><Copy size={14} /> Kopiera koden</>}
                    </button>
                  </div>
                )}
              </>
            )}

            {mode === 'join' && (
              <>
                <label className={labelCls}>Rumskod</label>
                <input className={inputCls} value={joinCode} onChange={e => setJoinCode(normalizeRoomCode(e.target.value))} placeholder="t.ex. ABCD2345" maxLength={ROOM_CODE_LENGTH} onKeyDown={e => e.key === 'Enter' && handleStart()} />
              </>
            )}

            {err && <p className="text-error text-sm mb-2">{err}</p>}
            <button
              className="w-full py-3.5 bg-primary text-white border-0 rounded-xl text-[17px] font-semibold cursor-pointer font-serif"
              onClick={handleStart}
              disabled={mode === 'create' && codeChecking}
            >
              {mode === 'solo' ? 'Starta' : mode === 'create' ? 'Skapa rum' : 'Gå med'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
