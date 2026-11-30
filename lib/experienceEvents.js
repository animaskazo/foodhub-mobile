const listeners = new Set();
export const onExperienceReset = listener => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const resetExperience = () => listeners.forEach(listener => listener());
