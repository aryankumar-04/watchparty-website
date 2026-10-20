import React, { useState } from 'react'
import AppSidebar from '../components/common/AppSidebar'
import MobileBottomNav from '../components/common/MobileBottomNav'
import { friendsList } from '../data/mockData'
import { useSettings } from '../context/SettingsContext'
import { Check, X, Clock } from 'lucide-react'

export default function FriendsView() {
  const { tag, username } = useSettings()
  const [activeTab, setActiveTab] = useState('all') // 'all' | 'pending'
  const [friends, setFriends] = useState(friendsList.all || [])
  const [pendingRequests, setPendingRequests] = useState(friendsList.pending || [])
  const [showAddModal, setShowAddModal] = useState(false)
  const [friendUsername, setFriendUsername] = useState('')
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [addFeedback, setAddFeedback] = useState('')

  const handleShare = () => {
    const inviteParam = tag ? tag.replace('#', '') : (username || 'user')
    const inviteUrl = `${window.location.origin}/friends?invite=${inviteParam}`
    if (navigator.clipboard) {
      navigator.clipboard.writeText(inviteUrl)
      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2000)
    }
  }

  const handleSendFriendRequest = (e) => {
    e.preventDefault()
    if (!friendUsername.trim()) return

    const newPending = {
      id: `req-${Date.now()}`,
      username: friendUsername.trim(),
      tag: friendUsername.includes('#') ? friendUsername.split('#')[1] : '0001',
      avatarUrl: '/assets/icons/avatar-mute-shadow.png',
      sentAt: 'Just now',
    }

    setPendingRequests((prev) => [...prev, newPending])
    setAddFeedback(`Friend request sent to ${friendUsername.trim()}!`)
    setFriendUsername('')
    setTimeout(() => {
      setAddFeedback('')
      setShowAddModal(false)
    }, 1500)
  }

  const handleCancelPending = (id) => {
    setPendingRequests((prev) => prev.filter((req) => req.id !== id))
  }

  return (
    <div className="flex h-[100dvh] md:h-auto md:min-h-screen overflow-hidden md:overflow-visible bg-[#17181c] text-white font-lato">
      {/* Icon Sidebar: Desktop/Tablet 72px rail (> 768px) */}
      <AppSidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-h-0 md:min-h-screen overflow-hidden md:overflow-visible w-full pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:pb-0 bg-[#17181c]">
          {/* Desktop & Tablet Header Bar (> 768px) */}
          <header className="hidden md:flex items-center justify-between px-8 pt-6 pb-3 select-none bg-[#17181c]">
            {/* Title */}
            <h1 className="font-sans font-semibold text-[20px] text-white tracking-normal">
              Friends
            </h1>

            {/* Desktop Action Buttons */}
            <div className="flex items-center gap-4">
              {/* Add Friend Button */}
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="flex items-center gap-1.5 text-[#a888ff] hover:text-[#bca4ff] font-semibold text-sm transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z" />
                </svg>
                <span>Add Friend</span>
              </button>

              {/* Share Button */}
              <button
                type="button"
                onClick={handleShare}
                className="p-1 text-[#a888ff] hover:text-[#bca4ff] transition-colors cursor-pointer"
                title="Share invite link"
                aria-label="Share"
              >
                {copyFeedback ? (
                  <Check className="w-5 h-5 text-emerald-400" />
                ) : (
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z" />
                  </svg>
                )}
              </button>
            </div>
          </header>

          {/* Mobile Header Bar (<= 768px, matching Image 6 / mobile (2).jpg) */}
          <header className="flex md:hidden items-center justify-between h-14 px-4 bg-[#212328] select-none flex-shrink-0">
            {/* Title */}
            <h1 className="font-sans font-semibold text-[20px] text-white">
              Friends
            </h1>

            {/* Mobile Actions */}
            <div className="flex items-center gap-4">
              {/* Add Friend Button */}
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="flex items-center gap-1.5 text-[#a888ff] font-semibold text-sm transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z" />
                </svg>
                <span>Add Friend</span>
              </button>

              {/* Share Icon Button */}
              <button
                type="button"
                onClick={handleShare}
                className="p-1 text-[#a888ff] transition-colors cursor-pointer"
                title="Share"
                aria-label="Share"
              >
                {copyFeedback ? (
                  <Check className="w-5 h-5 text-emerald-400" />
                ) : (
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z" />
                  </svg>
                )}
              </button>
            </div>
          </header>

          {/* Toast for copy feedback */}
          {copyFeedback && (
            <div className="mx-4 md:mx-8 my-2 px-3 py-1.5 bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg flex items-center gap-2 flex-shrink-0">
              <Check className="w-4 h-4 flex-shrink-0" />
              <span>Invite link copied to clipboard!</span>
            </div>
          )}

          {/* Tabs: "All Friends (0)" & "Pending (0)" directly below header */}
          <div className="flex border-b border-white/[0.08] px-4 md:px-8 select-none bg-[#212328] md:bg-transparent flex-shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`flex-1 sm:flex-none text-center pb-3 pt-2 text-sm sm:text-base font-semibold transition-colors relative cursor-pointer sm:px-6 ${
                activeTab === 'all'
                  ? 'text-[#a888ff]'
                  : 'text-white/60 hover:text-white/80'
              }`}
            >
              All Friends ({friends.length})
              {activeTab === 'all' && (
                <div className="absolute bottom-0 inset-x-0 h-0.5 bg-[#a888ff]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`flex-1 sm:flex-none text-center pb-3 pt-2 text-sm sm:text-base font-semibold transition-colors relative cursor-pointer sm:px-6 ${
                activeTab === 'pending'
                  ? 'text-[#a888ff]'
                  : 'text-white/60 hover:text-white/80'
              }`}
            >
              Pending ({pendingRequests.length})
              {activeTab === 'pending' && (
                <div className="absolute bottom-0 inset-x-0 h-0.5 bg-[#a888ff]" />
              )}
            </button>
          </div>

          {/* Tab Content: Scrollable content area */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar md:overflow-visible p-4 md:p-8 flex flex-col items-center pb-6 md:pb-8">
            {activeTab === 'all' && (
              <>
                {friends.length === 0 ? (
                  /* Empty State Matching Image 6 (mobile (2).jpg) */
                  <div className="max-w-md w-full flex flex-col items-center text-center px-4 pt-10 sm:pt-14 select-none">
                    <h2 className="text-white text-base sm:text-lg font-semibold mb-6 max-w-xs sm:max-w-sm leading-snug">
                      Add your friends to make inviting and joining rooms easier!
                    </h2>

                    <button
                      type="button"
                      onClick={() => setShowAddModal(true)}
                      className="bg-[#a888ff] hover:bg-[#956fff] active:translate-y-[1px] text-black font-semibold px-5 py-2.5 rounded-md text-sm flex items-center gap-2 transition-all shadow-md cursor-pointer"
                    >
                      <svg className="w-4 h-4 fill-black" viewBox="0 0 24 24">
                        <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z" />
                      </svg>
                      <span>Add Friend</span>
                    </button>
                  </div>
                ) : (
                  /* Friends List (if friends exist) */
                  <div className="w-full max-w-2xl grid gap-3">
                    {friends.map((friend) => (
                      <div
                        key={friend.id}
                        className="bg-[#1e1f25] border border-white/5 hover:border-white/10 rounded-xl p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={friend.avatarUrl || '/assets/icons/avatar-mute-shadow.png'}
                            alt={friend.name}
                            className="w-10 h-10 rounded-full object-cover"
                          />
                          <div>
                            <span className="text-white font-semibold text-sm block">
                              {friend.name}
                            </span>
                            <span className="text-white/40 text-xs">{friend.status || 'Offline'}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium transition-colors"
                        >
                          Invite to Room
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeTab === 'pending' && (
              <>
                {pendingRequests.length === 0 ? (
                  <div className="max-w-md w-full flex flex-col items-center text-center px-4 pt-10 sm:pt-14 select-none">
                    <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-4 text-white/40">
                      <Clock className="w-8 h-8" />
                    </div>
                    <h2 className="text-white text-base sm:text-lg font-bold mb-1">
                      No pending requests
                    </h2>
                    <p className="text-white/60 text-xs sm:text-sm max-w-xs mb-5">
                      Incoming and outgoing friend requests will appear here.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddModal(true)}
                      className="text-[#a888ff] hover:underline text-sm font-semibold cursor-pointer"
                    >
                      + Send a friend request
                    </button>
                  </div>
                ) : (
                  <div className="w-full max-w-2xl grid gap-3">
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="bg-[#1e1f25] border border-white/5 rounded-xl p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={req.avatarUrl}
                            alt={req.username}
                            className="w-10 h-10 rounded-full object-cover border border-white/10"
                          />
                          <div>
                            <span className="text-white font-semibold text-sm block">
                              {req.username}
                            </span>
                            <span className="text-white/40 text-xs">Outgoing request • {req.sentAt}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCancelPending(req.id)}
                          className="px-3 py-1.5 bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
      </div>

      {/* Add Friend Interactive Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs select-none">
          <div className="bg-[#1e1f25] border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            {/* Close button */}
            <button
              type="button"
              onClick={() => {
                setShowAddModal(false)
                setAddFeedback('')
              }}
              className="absolute top-4 right-4 p-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-[#a888ff]/15 border border-[#a888ff]/30 flex items-center justify-center text-[#a888ff]">
                <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                  <path d="M15 14c-2.67 0-8 1.33-8 4v2h16v-2c0-2.67-5.33-4-8-4zm-9-4V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 2a4 4 0 100-8 4 4 0 000 8z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Add a Friend</h3>
                <p className="text-xs text-white/50">Send an invitation to watch together</p>
              </div>
            </div>

            {addFeedback ? (
              <div className="p-4 bg-emerald-500/20 border border-emerald-500/30 rounded-xl text-emerald-300 text-sm flex items-center gap-2 mb-4">
                <Check className="w-5 h-5 flex-shrink-0" />
                <span>{addFeedback}</span>
              </div>
            ) : (
              <form onSubmit={handleSendFriendRequest}>
                <div className="mb-4">
                  <label htmlFor="friend-input" className="block text-xs font-semibold text-white/70 mb-2 uppercase tracking-wider">
                    Friend Username or Tag
                  </label>
                  <div className="relative">
                    <input
                      id="friend-input"
                      type="text"
                      value={friendUsername}
                      onChange={(e) => setFriendUsername(e.target.value)}
                      placeholder="e.g. Shadow#5533 or username"
                      className="w-full bg-[#17181c] border border-white/15 focus:border-[#a888ff] focus:ring-1 focus:ring-[#a888ff] rounded-xl px-4 py-2.5 text-sm text-white placeholder-white/30 outline-hidden transition-all"
                      autoFocus
                    />
                  </div>
                  <p className="text-[11px] text-white/40 mt-1.5">
                    Your username: <span className="text-white/70 font-semibold">{currentUser?.username || 'Mute Shadow#5533'}</span>
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 rounded-lg text-sm text-white/70 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!friendUsername.trim()}
                    className="bg-[#a888ff] hover:bg-[#956fff] disabled:opacity-50 disabled:cursor-not-allowed text-black font-semibold px-4 py-2 rounded-lg text-sm transition-all shadow-sm cursor-pointer"
                  >
                    Send Request
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Fixed at bottom on <= 768px) */}
      <MobileBottomNav activeTab="friends" />
    </div>
  )
}
