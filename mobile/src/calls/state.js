let pendingIncomingCall = null;
export const setPendingIncomingCall = (call) => { pendingIncomingCall = call; };
export const takePendingIncomingCall = () => { const call = pendingIncomingCall; pendingIncomingCall = null; return call; };
