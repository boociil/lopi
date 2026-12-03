import { CalendarBody } from "@/components/calender_modules/calendar-body";
import { CalendarProvider } from "@/components/calender_modules/contexts/calendar-context";
import { DndProvider } from "@/components/calender_modules/contexts/dnd-context";
import { pairIEventDenganUser, pinjam_zoom, PinjamZoomIEvent, producePinjamZoomIEvent, producePinjamZoomIEventFromZoomApp, zoom_app } from "./types";
import { type SharedData, type User } from "@/types";
import { produceCalenderUser, SettingCalender, type IEvent, type IUser } from "@/components/calender_modules/interfaces";
import { AddEditEventDialog } from "./dialog/add-edit-event-dialog";
import DeleteEventDialog from "./dialog/delete-event-dialog";
import { DndConfirmationDialog } from "./dialog/dnd-confirmation-dialog";
import { EventDetailsDialog } from "./dialog/event-details-dialog";
import { EventDropConfirmationDialog } from "./dialog/event-drop-confirmation-dialog";
import { EventListDialog } from "./dialog/events-list-dialog";
import { TCalendarView } from "@/components/calender_modules/types";
import { toast } from "sonner";
import { usePage } from "@inertiajs/react";
import { formatDate, formatTime } from "@/components/calender_modules/helpers";
import { useApi } from "@/lib/API/useApi";
import { progress } from '@inertiajs/react'
import { CalendarHeader } from "@/components/calender_modules/header/calendar-header";
import { useLoading } from "../LoadingContext";
import { useEffect, useState } from "react";

export function PinjamZoomCalender({
        user,
        have_zoom_peran,
    }: {
        user: User[];
        have_zoom_peran: boolean;
}) {

    const {setIsLoading} = useLoading();
    const [isFirst, setIsFirst] = useState<boolean>(true);
    const axiosClient = useApi();
    const auth = usePage<SharedData>().props.auth;

    const settingCalender: SettingCalender = {
        showTime: true,
        name_event: 'kegiatan',
        calender_show: ["week", "month","agenda"],
        show_filter: true,
        filter_name: [['green', 'statsulbar'], ['yellow', 'sp2020']],
        show_filter_user: false
    }
    const _user: IUser[] = produceCalenderUser(user, [], []);
    const [_allEvents, _setAllEvents] = useState<PinjamZoomIEvent[]>([])

    useEffect(() => {
            if(isFirst){
                toast.info('Meload data baru')
                setIsLoading(true)
                progress.start()
                axiosClient.post(route("pinjam-zoom-index"))
                    .then(function (response: any) {
                        try {

                            const _allEvents_: PinjamZoomIEvent[] = producePinjamZoomIEvent(response.data.pinjam_zoom_data as pinjam_zoom[]);

                            producePinjamZoomIEventFromZoomApp(_allEvents_, response.data.zoom_statsulbar.data as zoom_app[], 'statsulbar');
                            producePinjamZoomIEventFromZoomApp(_allEvents_, response.data.zoom_sp2020.data as zoom_app[], 'sp2020');
                            pairIEventDenganUser(_allEvents_ as PinjamZoomIEvent[], _user)

                            _setAllEvents(_allEvents_)
                            setIsFirst(false)
                            progress.finish()
                            setIsLoading(false)
                            toast.success('Berhasil mendapatkan data baru')
                        } catch (error) {
                            console.log(error)
                            progress.finish()
                            setIsLoading(false)
                            toast.error('Gagal mendapatkan data baru')
                        }
                    })
                    .catch(function (error: any) {
                        console.log(error)
                        progress.finish()
                        setIsLoading(false)
                        toast.error('Gagal mendapatkan data baru!')
                    });
            }
        }, []);

    /////////////////////
    function reload_data(selectedDate: Date, currentView: TCalendarView, setAllEventsOri: (_allEvents: IEvent[]) => void){
        toast.info('Meload data baru')
        setIsLoading(true)
        progress.start()
        axiosClient.post(route("pinjam-zoom-index"), {'selectedDate': selectedDate.toISOString(), view: currentView})
            .then(function (response: any) {
                try {

                    const _allEvents_: PinjamZoomIEvent[] = producePinjamZoomIEvent(response.data.pinjam_zoom_data as pinjam_zoom[]);

                    producePinjamZoomIEventFromZoomApp(_allEvents_, response.data.zoom_statsulbar.data as zoom_app[], 'statsulbar');
                    producePinjamZoomIEventFromZoomApp(_allEvents_, response.data.zoom_sp2020.data as zoom_app[], 'sp2020');
                    pairIEventDenganUser(_allEvents_ as PinjamZoomIEvent[], _user)

                    setAllEventsOri(_allEvents_)
                    progress.finish()
                    setIsLoading(false)
                    toast.success('Berhasil mendapatkan data baru')
                } catch (error) {
                    console.log(error)
                    progress.finish()
                    setIsLoading(false)
                    toast.error('Gagal mendapatkan data baru')
                }
            })
            .catch(function (error: any) {
                console.log(error)
                progress.finish()
                setIsLoading(false)
                toast.error('Gagal mendapatkan data baru!')
            });
    }

     function updateDataRequest(event: IEvent, use24HourFormat: boolean, updateEvent: (newEvent: IEvent) => void, cancel: () => void){
        const data = {
            id: event.id,
            kegiatan:  event.title,
            tipe: 'sekali',
            tanggal:  formatDate(event.startDate),
            tanggal_awal: formatDate(event.startDate),
            tanggal_akhir: formatDate(event.startDate),
            waktu_awal: formatTime(event.startDate, use24HourFormat),
            waktu_akhir:  formatTime(event.endDate, use24HourFormat),
            status: 'menunggu',
        }
        setIsLoading(true)
        toast.info('Mencoba mengubah data')
        progress.start()
        axiosClient.post(route("pinjam-zoom-ubah", { pinjamZoom: event.id }), data)
            .then(function (response: any) {
                try {
                    const return_data: IEvent[] = producePinjamZoomIEvent([response.data.data] as pinjam_zoom[]);
                    pairIEventDenganUser(return_data  as PinjamZoomIEvent[], _user)
                    updateEvent(return_data[0])
                    progress.finish()
                    setIsLoading(false)
                    toast.success('Berhasil mengubah data')
                } catch (error) {
                    console.log(error)
                    progress.finish()
                    setIsLoading(false)
                    toast.error('Gagal mengubah data')
                    cancel()
                }
            })
            .catch(function (error: any) {
                console.log(error)
                progress.finish()
                setIsLoading(false)
                toast.error('Gagal mengubah data')
            });
    }

    function havePeran(peran: string):  boolean{
        return have_zoom_peran
    }
    function canAdd():  boolean{
        return false
    }
    function canChange(event: IEvent):  boolean{
        const event_ = event as PinjamZoomIEvent
        if(!event_.pinjam_zoom_ori){
            return false
        }
        if(event_.pinjam_zoom_ori.jadwal_id){
            return false
        }
        if(have_zoom_peran || event_.pinjam_zoom_ori.pembuat_username == auth.user.username){
            return true
        }else{
            return false
        }
    }
    function canDelete(event: IEvent):  boolean{
        const event_ = event as PinjamZoomIEvent
        if(!event_.pinjam_zoom_ori){
            // Meeting yang dibuat langsung di Zoom tidak punya record lokal.
            // Hanya admin zoom yang boleh menghapusnya.
            return have_zoom_peran && !!event_.zoom_meeting_id && !!event_.zoom_akun
        }
        if(event_.pinjam_zoom_ori.jadwal_id){
            return false
        }
        if(have_zoom_peran || event_.pinjam_zoom_ori.pembuat_username == auth.user.username){
            return true
        }else{
            return false
        }
    }
    function canApprove(event: IEvent):  boolean{
        const event_ = event as PinjamZoomIEvent
        if(!event_.pinjam_zoom_ori){
            return false
        }
        if(have_zoom_peran && event_.pinjam_zoom_ori.status == 'menunggu'){
            return true
        }else{
            return false
        }
    }

    return (
        <>{!isFirst &&
             <CalendarProvider settingCalender={settingCalender}
                _user={_user}
                _allEvents={_allEvents}

                AddEditEventDialog={AddEditEventDialog}
                DeleteEventDialog={DeleteEventDialog}
                DndConfirmationDialog={DndConfirmationDialog}
                EventDetailsDialog={EventDetailsDialog}
                EventDropConfirmationDialog={EventDropConfirmationDialog}
                EventListDialog={EventListDialog}
                reload_data={reload_data}
                updateDataRequest={updateDataRequest}
                havePeran={havePeran}
                canAdd={canAdd}
                canChange={canChange}
                canDelete={canDelete}
                canApprove={canApprove}
            >
                <DndProvider showConfirmation={true}>
                    <div className="w-full rounded-xl mx-2">
                        <CalendarHeader />
                        <CalendarBody />
                    </div>
                </DndProvider>
            </CalendarProvider>
        }</>

    );
}
