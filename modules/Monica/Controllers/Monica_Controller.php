<?php

namespace Modules\Monica\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;

use Inertia\Inertia;

class Monica_Controller extends Controller
{

    public function index(Request $request)
    {
         return Inertia::render('monica/inde');
    }
}
