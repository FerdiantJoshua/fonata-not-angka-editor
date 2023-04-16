export interface Bar {
    numberOfBeats: number;
    noteSize: NoteSize;
    beats: NoteContainer[];
}
export interface NoteContainer {
    type: ContainerType;
    tripletType: TripletType | null;
    value: NoteContainer[] | Note;
}
export interface Note {
    duration: NoteDuration;
    value: number | string;
}

export enum ContainerType {
    CONTAINER = "CONTAINER",
    TERMINAL = "TERMINAL"
}
export enum TripletType {
    TRIPLET = "TRIPLET",
    DUPLET = "DUPLET",
}
export enum NoteSize {
    FOURTH = "FOURTH", // e.g. 3/4, 4/4, etc.
    EIGHTH = "EIGHTH" // e.g. 3/8, 6/8, 12/8, etc.
}
export enum NoteDuration {
    CROTCHET = "CROTCHET",
    QUAVER = "QUAVER",
    SEMIQUAVER = "SEMIQUAVER",
    DEMISEMIQUAVER = "DEMISEMIQUAVER"
}
