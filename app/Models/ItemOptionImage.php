<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ItemOptionImage extends Model
{
    protected $fillable = ['item_id', 'option_type', 'option_value', 'image_path'];

    public function item()
    {
        return $this->belongsTo(Item::class);
    }
}
