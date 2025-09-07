'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Subject extends Model {
    static associate(models) {
      // Предмет принадлежит группе
      Subject.belongsTo(models.Group, {
        foreignKey: 'groupId',
        as: 'group'
      });
      
      // Предмет имеет много задач
      Subject.hasMany(models.Task, {
        foreignKey: 'subjectId',
        as: 'tasks'
      });
    }
  }
  Subject.init({
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: {
          msg: 'Название предмета не может быть пустым'
        },
        len: {
          args: [1, 255],
          msg: 'Название предмета должно быть от 1 до 255 символов'
        }
      }
    },
    groupId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Groups',
        key: 'id'
      },
      onDelete: 'CASCADE'
    },
    // Статус модерации для предметов, добавленных пользователями
    status: {
      type: DataTypes.ENUM('approved', 'pending', 'rejected'),
      defaultValue: 'approved', // Для предметов, добавленных куратором - сразу approved
      allowNull: false
    },
    // Кто добавил предмет (нужно для модерации)
    addedBy: {
      type: DataTypes.INTEGER,
      references: {
        model: 'Users',
        key: 'id'
      }
    }
  }, {
    sequelize,
    modelName: 'Subject',
    indexes: [
      {
        unique: true,
        fields: ['name', 'groupId'],
        name: 'subject_name_group_unique'
      }
    ]
  });
  indexes: [
    {
        unique: true,
        fields: ['name', 'groupId'],
        name: 'subject_name_group_unique'
    },
    {
        fields: ['status'],
        name: 'subject_status_index'
    },
    {
        fields: ['addedBy'],
        name: 'subject_added_by_index'
    }
]
  return Subject;
};