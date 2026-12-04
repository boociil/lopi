import { TrashIcon } from "lucide-react";
import { toast } from "sonner";
import { useCalendar } from "@/components/calender_modules/contexts/calendar-context";
import { Delete_Event_Dialog_IProps } from "@/components/calender_modules/dialogs/props-dialog";
import { IEvent } from "@/components/calender_modules/interfaces";
import { progress as progressIndikator } from '@inertiajs/react'
import { capitalizeWords } from "@/components/calender_modules/helpers";
import { HoldToDeleteButton } from "@/components/hold-to-delete-button";

export default function DeleteEventDialog({ eventId }: Delete_Event_Dialog_IProps) {
	const { removeEvent , settingCalender, getEvent, axiosClient} = useCalendar();

    if (!eventId) {
		return null;
	}

    const eventItem: IEvent | undefined = getEvent(eventId)
    if(!eventItem){
        return null
    }

	const deleteEvent = () => {
        progressIndikator.start()
        return axiosClient.post(route("pinjam-mobil-hapus", {pinjamMobil: eventId}))
            .then(function () {
                removeEvent(eventId);
                progressIndikator.finish()
                toast.success(capitalizeWords(settingCalender.name_event)+" telah dihapus dengan sukses.");
            })
            .catch(function () {
                progressIndikator.finish()
                toast.error("Kesalahan saat menghapus "+capitalizeWords(settingCalender.name_event)+".");
            });
	};

	return (
		<HoldToDeleteButton onConfirm={deleteEvent}>
			<TrashIcon className="size-4" />
			Hapus
		</HoldToDeleteButton>
	);
}
