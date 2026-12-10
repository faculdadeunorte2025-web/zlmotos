const user = { uid: 'u1', email: 'jean@zl.com', isAnonymous: false };
export const getAuth = () => ({ currentUser: user });
export const onAuthStateChanged = (a, cb) => { setTimeout(() => cb(user), 50); return () => {}; };
export const signInWithEmailAndPassword = async () => ({ user });
export const signOut = async () => {}; export const updatePassword = async () => {};
