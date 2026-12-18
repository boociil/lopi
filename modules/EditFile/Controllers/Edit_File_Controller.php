<?php

namespace Modules\EditFile\Controllers;

use App\Http\Controllers\Controller;
use Inertia\Inertia;

class Edit_File_Controller extends Controller
{
    public function pdf()
    {
        return Inertia::render('edit-file/pdf');
    }

    public function jpg()
    {
        return Inertia::render('edit-file/jpg');
    }

    public function png()
    {
        return Inertia::render('edit-file/png');
    }
}
